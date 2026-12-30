from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import JobPostStatus, PayUnit, UserRole
from app.core.query_utils import utcnow
from app.models.area import Area
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from tests.conftest import make_user, set_auth_cookie


async def test_me_posts_scoped_to_caller_with_status_filters_and_reply_count(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    alice = await make_user(db_session, role=UserRole.USER, name="Alice Poster")
    bob = await make_user(db_session, role=UserRole.USER, name="Bob Poster")
    worker = await make_user(db_session, role=UserRole.USER, name="Worker One")

    # Guest -> 401
    assert (await client.get("/api/me/posts")).status_code == 401

    open_job = JobPost(
        title="Alice open job",
        description="Alice open cleaning job in Mirpur.",
        category="Cleaning",
        area_id=mirpur.id,
        pay_amount=800,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801711110001",
        show_phone_publicly=False,
        status=JobPostStatus.OPEN,
        author_id=alice.id,
    )
    filled_job = JobPost(
        title="Alice filled job",
        description="Alice filled plumbing job in Mirpur.",
        category="Plumbing",
        area_id=mirpur.id,
        pay_amount=500,
        pay_unit=PayUnit.FIXED,
        contact_phone="+8801711110002",
        status=JobPostStatus.FILLED,
        author_id=alice.id,
    )
    expired_job = JobPost(
        title="Alice expired job",
        description="Alice expired painting job in Mirpur.",
        category="Painting",
        area_id=mirpur.id,
        pay_amount=1000,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801711110003",
        status=JobPostStatus.OPEN,
        expires_at=utcnow() - timedelta(hours=2),
        author_id=alice.id,
    )
    removed_job = JobPost(
        title="Alice removed job",
        description="Alice removed delivery job in Mirpur.",
        category="Delivery / Errands",
        area_id=mirpur.id,
        pay_amount=300,
        pay_unit=PayUnit.HOUR,
        contact_phone="+8801711110004",
        status=JobPostStatus.REMOVED,
        author_id=alice.id,
    )
    bob_job = JobPost(
        title="Bob private job",
        description="Should never appear in Alice's /api/me/posts.",
        category="Cleaning",
        area_id=mirpur.id,
        pay_amount=900,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801711110005",
        status=JobPostStatus.OPEN,
        author_id=bob.id,
    )
    db_session.add_all([open_job, filled_job, expired_job, removed_job, bob_job])
    await db_session.flush()

    db_session.add(
        JobReply(
            job_post_id=open_job.id,
            worker_id=worker.id,
            display_name="Worker One",
            phone="+8801811110001",
            agrees_to_pay=True,
        )
    )
    await db_session.commit()

    set_auth_cookie(client, alice)
    all_resp = await client.get("/api/me/posts")
    assert all_resp.status_code == 200
    assert all_resp.json()["total"] == 4
    by_title = {item["title"]: item for item in all_resp.json()["items"]}
    assert "Bob private job" not in by_title
    assert by_title["Alice open job"]["reply_count"] == 1
    assert by_title["Alice open job"]["contact_phone"] == "+8801711110001"
    assert by_title["Alice open job"]["can_manage"] is True
    assert by_title["Alice expired job"]["status"] == "expired"
    assert by_title["Alice filled job"]["reply_count"] == 0

    assert (await client.get("/api/me/posts", params={"status": "open"})).json()["total"] == 1
    assert (await client.get("/api/me/posts", params={"status": "filled"})).json()["total"] == 1
    assert (await client.get("/api/me/posts", params={"status": "expired"})).json()["total"] == 1
    assert (await client.get("/api/me/posts", params={"status": "removed"})).json()["total"] == 1


async def test_me_replies_scoped_to_caller_and_handles_removed_parent_job(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    banani = await db_session.scalar(select(Area).where(Area.slug == "banani"))
    assert banani is not None
    poster = await make_user(db_session, role=UserRole.USER, name="Job Poster")
    worker = await make_user(db_session, role=UserRole.USER, name="Reply Worker")
    other_worker = await make_user(db_session, role=UserRole.USER, name="Other Worker")

    # Guest -> 401
    assert (await client.get("/api/me/replies")).status_code == 401

    open_job = JobPost(
        title="Banani open gardening job",
        description="Secret description text that should not appear in my replies.",
        category="Gardening",
        area_id=banani.id,
        pay_amount=750,
        pay_unit=PayUnit.DAY,
        is_negotiable=True,
        contact_phone="+8801799998888",
        show_phone_publicly=False,
        status=JobPostStatus.OPEN,
        author_id=poster.id,
    )
    removed_job = JobPost(
        title="Banani removed plumbing job",
        description="Removed job description should not leak here.",
        category="Plumbing",
        area_id=banani.id,
        pay_amount=600,
        pay_unit=PayUnit.FIXED,
        contact_phone="+8801799997777",
        show_phone_publicly=True,
        status=JobPostStatus.REMOVED,
        author_id=poster.id,
    )
    db_session.add_all([open_job, removed_job])
    await db_session.flush()

    db_session.add_all(
        [
            JobReply(
                job_post_id=open_job.id,
                worker_id=worker.id,
                display_name="My Reply Open",
                phone="+8801812345678",
                agrees_to_pay=True,
            ),
            JobReply(
                job_post_id=removed_job.id,
                worker_id=worker.id,
                display_name="My Reply Removed",
                phone="+8801812345678",
                agrees_to_pay=True,
            ),
            JobReply(
                job_post_id=open_job.id,
                worker_id=other_worker.id,
                display_name="Someone Else",
                phone="+8801912345678",
                agrees_to_pay=True,
            ),
        ]
    )
    await db_session.commit()

    set_auth_cookie(client, worker)
    resp = await client.get("/api/me/replies")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    by_name = {item["display_name"]: item for item in body["items"]}
    assert "Someone Else" not in by_name
    assert by_name["My Reply Open"]["job_status"] == "open"
    assert by_name["My Reply Open"]["job_area"]["slug"] == "banani"
    assert by_name["My Reply Open"]["job_pay_display"] == "৳ 750 / day"
    assert by_name["My Reply Removed"]["job_status"] == "removed"
    # Zero leaked poster phone or description
    assert "+8801799998888" not in resp.text
    assert "+8801799997777" not in resp.text
    assert "Removed job description" not in resp.text
