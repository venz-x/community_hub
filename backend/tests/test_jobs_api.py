from datetime import datetime, timedelta
from uuid import uuid4

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import DEFAULT_CITY, JobPostStatus, PayUnit, UserRole
from app.core.query_utils import today_dhaka, utcnow
from app.models.area import Area
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from tests.conftest import clear_auth_cookie, make_user, set_auth_cookie


async def test_list_jobs_public_filters_pagination_and_removed_rbac(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    resp = await client.get("/api/jobs")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 6
    assert len(data["items"]) == 6
    assert data["page"] == 1
    assert data["pages"] == 1

    # Seeded jobs have no replies -> reply_count coalesced to 0
    assert all(item["reply_count"] == 0 for item in data["items"])
    # Never expose author email or google_sub
    assert "seed-admin@example.local" not in resp.text
    assert "seed-placeholder-admin" not in resp.text

    # Filter by area_id, category, pay_unit, escaped q
    dhanmondi = await db_session.scalar(select(Area).where(Area.slug == "dhanmondi"))
    assert dhanmondi is not None
    by_area = await client.get("/api/jobs", params={"area_id": dhanmondi.id})
    assert by_area.status_code == 200
    assert by_area.json()["total"] == 1
    assert by_area.json()["items"][0]["area"]["slug"] == "dhanmondi"

    by_cat = await client.get("/api/jobs", params={"category": "Plumbing"})
    assert by_cat.status_code == 200
    assert by_cat.json()["total"] == 1

    by_unit = await client.get("/api/jobs", params={"pay_unit": "hour"})
    assert by_unit.status_code == 200
    assert by_unit.json()["total"] == 2

    # Escaped LIKE
    assert (await client.get("/api/jobs", params={"q": "%"})).json()["total"] == 0
    assert (await client.get("/api/jobs", params={"q": "ceiling fan"})).json()["total"] == 1

    # Unknown category -> 422
    bad_cat = await client.get("/api/jobs", params={"category": "Astronaut"})
    assert bad_cat.status_code == 422

    # Pagination
    paged = await client.get("/api/jobs", params={"page": 2, "page_size": 4})
    assert paged.status_code == 200
    assert paged.json()["pages"] == 2
    assert len(paged.json()["items"]) == 2

    # status=removed requires mod/admin
    assert (await client.get("/api/jobs", params={"status": "removed"})).status_code == 403
    user = await make_user(db_session, role=UserRole.USER)
    set_auth_cookie(client, user)
    assert (await client.get("/api/jobs", params={"status": "removed"})).status_code == 403

    mod = await make_user(db_session, role=UserRole.MOD)
    set_auth_cookie(client, mod)
    assert (await client.get("/api/jobs", params={"status": "removed"})).status_code == 200


async def test_job_contact_privacy_masking_across_statuses_and_roles(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    author = await make_user(
        db_session,
        role=UserRole.USER,
        name="Author Rahman",
        email="secret-author-email@gmail.com",
        sub="secret-author-sub-999",
    )
    other_user = await make_user(db_session, role=UserRole.USER, name="Other Viewer")
    mod = await make_user(db_session, role=UserRole.MOD, name="Mod Viewer")
    admin = await make_user(db_session, role=UserRole.ADMIN, name="Admin Viewer")

    private_job = JobPost(
        title="Private phone plumbing job",
        description="Repair kitchen tap and drainage line in Mirpur apartment.",
        category="Plumbing",
        area_id=mirpur.id,
        pay_amount=500,
        pay_unit=PayUnit.FIXED,
        contact_phone="+8801711112222",
        show_phone_publicly=False,
        status=JobPostStatus.OPEN,
        author_id=author.id,
    )
    public_job = JobPost(
        title="Public phone painting job",
        description="Touch up living room walls with interior emulsion paint.",
        category="Painting",
        area_id=mirpur.id,
        pay_amount=1000,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801811112222",
        show_phone_publicly=True,
        status=JobPostStatus.OPEN,
        author_id=author.id,
    )
    db_session.add_all([private_job, public_job])
    await db_session.commit()

    # 1. Private phone job: guest & other user get masked phone/links; author/mod/admin see real phone
    clear_auth_cookie(client)
    guest_priv = (await client.get(f"/api/jobs/{private_job.id}")).json()
    assert guest_priv["contact_phone"] is None
    assert guest_priv["contact_links"] is None
    assert guest_priv["can_manage"] is False
    assert guest_priv["author_name"] == "Author Rahman"
    assert "secret-author-email@gmail.com" not in str(guest_priv)
    assert "secret-author-sub-999" not in str(guest_priv)

    set_auth_cookie(client, other_user)
    other_priv = (await client.get(f"/api/jobs/{private_job.id}")).json()
    assert other_priv["contact_phone"] is None
    assert other_priv["contact_links"] is None
    assert other_priv["can_manage"] is False

    for privileged in (author, mod, admin):
        set_auth_cookie(client, privileged)
        priv_data = (await client.get(f"/api/jobs/{private_job.id}")).json()
        assert priv_data["contact_phone"] == "+8801711112222"
        assert priv_data["contact_links"]["tel"] == "tel:+8801711112222"
        assert priv_data["can_manage"] is True

    # 2. Public phone job: guest sees phone while OPEN
    clear_auth_cookie(client)
    guest_open = (await client.get(f"/api/jobs/{public_job.id}")).json()
    assert guest_open["contact_phone"] == "+8801811112222"
    assert guest_open["contact_links"]["whatsapp"] == "https://wa.me/8801811112222"

    # Once FILLED -> guest gets masked contact
    public_job.status = JobPostStatus.FILLED
    await db_session.commit()
    guest_filled = (await client.get(f"/api/jobs/{public_job.id}")).json()
    assert guest_filled["status"] == "filled"
    assert guest_filled["contact_phone"] is None
    assert guest_filled["contact_links"] is None

    # Once EXPIRED -> guest gets masked contact
    public_job.status = JobPostStatus.OPEN
    public_job.expires_at = utcnow() - timedelta(hours=1)
    await db_session.commit()
    guest_expired = (await client.get(f"/api/jobs/{public_job.id}")).json()
    assert guest_expired["status"] == "expired"
    assert guest_expired["contact_phone"] is None
    assert guest_expired["contact_links"] is None

    # Once REMOVED -> guest gets 404; author/mod see it with contact
    public_job.status = JobPostStatus.REMOVED
    await db_session.commit()
    assert (await client.get(f"/api/jobs/{public_job.id}")).status_code == 404
    set_auth_cookie(client, mod)
    mod_removed = (await client.get(f"/api/jobs/{public_job.id}")).json()
    assert mod_removed["status"] == "removed"
    assert mod_removed["contact_phone"] == "+8801811112222"


async def test_effective_expiration_and_reply_count_aggregation(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    banani = await db_session.scalar(select(Area).where(Area.slug == "banani"))
    assert banani is not None
    author = await make_user(db_session, role=UserRole.USER)
    worker1 = await make_user(db_session, role=UserRole.USER)
    worker2 = await make_user(db_session, role=UserRole.USER)

    expired_job = JobPost(
        title="Past expiry cleaning job",
        description="Deep clean balcony and windows in Banani flat.",
        category="Cleaning",
        area_id=banani.id,
        pay_amount=1500,
        pay_unit=PayUnit.FIXED,
        contact_phone="+8801911112222",
        show_phone_publicly=True,
        status=JobPostStatus.OPEN,
        expires_at=utcnow() - timedelta(minutes=10),
        author_id=author.id,
    )
    active_job_with_replies = JobPost(
        title="Active job with two replies",
        description="Need electrical switchboard inspection and fan fitting.",
        category="Electrical",
        area_id=banani.id,
        pay_amount=800,
        pay_unit=PayUnit.FIXED,
        contact_phone="+8801911113333",
        show_phone_publicly=False,
        status=JobPostStatus.OPEN,
        author_id=author.id,
    )
    active_job_zero_replies = JobPost(
        title="Active job with zero replies",
        description="Need rooftop plant trimming and garden cleanup.",
        category="Gardening",
        area_id=banani.id,
        pay_amount=600,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801911114444",
        show_phone_publicly=False,
        status=JobPostStatus.OPEN,
        author_id=author.id,
    )
    db_session.add_all([expired_job, active_job_with_replies, active_job_zero_replies])
    await db_session.flush()

    db_session.add_all(
        [
            JobReply(
                job_post_id=active_job_with_replies.id,
                worker_id=worker1.id,
                display_name="Worker One",
                phone="+8801722221111",
                note="Available tomorrow morning",
            ),
            JobReply(
                job_post_id=active_job_with_replies.id,
                worker_id=worker2.id,
                display_name="Worker Two",
                phone="+8801722222222",
                note="Can bring tools",
            ),
        ]
    )
    await db_session.commit()

    # Expired job excluded from status=open, included in status=expired, viewable by direct link
    open_ids = [item["id"] for item in (await client.get("/api/jobs", params={"status": "open"})).json()["items"]]
    assert str(expired_job.id) not in open_ids

    expired_resp = await client.get("/api/jobs", params={"status": "expired"})
    assert expired_resp.status_code == 200
    expired_items = expired_resp.json()["items"]
    assert [item["id"] for item in expired_items] == [str(expired_job.id)]
    assert expired_items[0]["status"] == "expired"
    assert expired_items[0]["contact_phone"] is None

    direct_expired = await client.get(f"/api/jobs/{expired_job.id}")
    assert direct_expired.status_code == 200
    assert direct_expired.json()["status"] == "expired"
    assert direct_expired.json()["contact_phone"] is None

    # reply_count verified on both list and detail (2 replies and 0 replies, no reply phone leaks)
    list_resp = await client.get("/api/jobs", params={"area_id": banani.id})
    assert list_resp.status_code == 200
    by_id = {item["id"]: item for item in list_resp.json()["items"]}
    assert by_id[str(active_job_with_replies.id)]["reply_count"] == 2
    assert by_id[str(active_job_zero_replies.id)]["reply_count"] == 0
    assert "+8801722221111" not in list_resp.text
    assert "+8801722222222" not in list_resp.text

    detail_two = (await client.get(f"/api/jobs/{active_job_with_replies.id}")).json()
    assert detail_two["reply_count"] == 2
    detail_zero = (await client.get(f"/api/jobs/{active_job_zero_replies.id}")).json()
    assert detail_zero["reply_count"] == 0


async def test_create_job_validation_and_server_owned_fields(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    inactive_area = Area(
        city=DEFAULT_CITY,
        name="Inactive Job Area",
        slug="inactive-job-area",
        is_active=False,
    )
    db_session.add(inactive_area)
    await db_session.commit()

    today = today_dhaka()
    base_payload = {
        "title": "Need helper for furniture moving",
        "description": "Move wardrobe, bed, and boxes from 2nd floor to van in Mirpur.",
        "category": "Moving / Loading",
        "area_id": mirpur.id,
        "landmark": "Near Mirpur 10",
        "pay_amount": 1200,
        "pay_unit": "fixed",
        "is_negotiable": True,
        "workers_needed": 2,
        "work_date": today.isoformat(),
        "contact_phone": "01712-345678",
        "show_phone_publicly": False,
        # Client-injected server-owned fields must be ignored
        "author_id": str(uuid4()),
        "status": "filled",
        "expires_at": (utcnow() + timedelta(days=90)).isoformat(),
    }

    # Guest -> 401
    assert (await client.post("/api/jobs", json=base_payload)).status_code == 401

    # Banned user -> 403
    banned = await make_user(db_session, role=UserRole.USER, is_banned=True)
    set_auth_cookie(client, banned)
    assert (await client.post("/api/jobs", json=base_payload)).status_code == 403

    # Active user -> 201
    author = await make_user(db_session, role=UserRole.USER, name="Job Poster")
    set_auth_cookie(client, author)
    created = await client.post("/api/jobs", json=base_payload)
    assert created.status_code == 201
    body = created.json()
    assert body["author_id"] == str(author.id)
    assert body["status"] == "open"
    assert body["contact_phone"] == "+8801712345678"
    assert body["pay_display"] == "৳ 1,200 / fixed"
    assert body["can_manage"] is True
    assert body["reply_count"] == 0

    expires_at = datetime.fromisoformat(body["expires_at"])
    delta_days = (expires_at - utcnow()).total_seconds() / 86400
    assert 6.9 <= delta_days <= 7.1

    # Validation checks
    missing_area = {k: v for k, v in base_payload.items() if k != "area_id"}
    assert (await client.post("/api/jobs", json=missing_area)).status_code == 422
    assert (await client.post("/api/jobs", json={**base_payload, "area_id": inactive_area.id})).status_code == 400
    assert (await client.post("/api/jobs", json={**base_payload, "area_id": 999999})).status_code == 400
    assert (await client.post("/api/jobs", json={**base_payload, "pay_amount": 0})).status_code == 422
    assert (await client.post("/api/jobs", json={**base_payload, "category": "Unknown"})).status_code == 422
    assert (await client.post("/api/jobs", json={**base_payload, "contact_phone": "01012345678"})).status_code == 422
    yesterday = (today - timedelta(days=1)).isoformat()
    assert (await client.post("/api/jobs", json={**base_payload, "work_date": yesterday})).status_code == 422


async def test_patch_fill_and_soft_delete_job_workflows(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    author = await make_user(db_session, role=UserRole.USER, name="Owner User")
    other_user = await make_user(db_session, role=UserRole.USER, name="Stranger")
    mod = await make_user(db_session, role=UserRole.MOD, name="Mod User")

    past_work_date = today_dhaka() - timedelta(days=3)
    job = JobPost(
        title="Original job with past work date",
        description="Older posting whose scheduled work date has already passed.",
        category="Cleaning",
        area_id=mirpur.id,
        landmark="Initial Landmark",
        pay_amount=900,
        pay_unit=PayUnit.DAY,
        work_date=past_work_date,
        contact_phone="+8801712345678",
        show_phone_publicly=True,
        status=JobPostStatus.OPEN,
        author_id=author.id,
    )
    db_session.add(job)
    await db_session.commit()

    # Unrelated user cannot patch, fill, or delete -> 403
    set_auth_cookie(client, other_user)
    assert (await client.patch(f"/api/jobs/{job.id}", json={"title": "Hacked"})).status_code == 403
    assert (await client.post(f"/api/jobs/{job.id}/fill")).status_code == 403
    assert (await client.delete(f"/api/jobs/{job.id}")).status_code == 403

    # Author edits title on job with existing past work_date -> 200 (must not fail!)
    set_auth_cookie(client, author)
    edited_title = await client.patch(
        f"/api/jobs/{job.id}",
        json={"title": "Updated title on older job"},
    )
    assert edited_title.status_code == 200
    assert edited_title.json()["title"] == "Updated title on older job"
    assert edited_title.json()["work_date"] == past_work_date.isoformat()

    # Author clears optional fields (landmark and work_date) with explicit null -> 200
    cleared = await client.patch(
        f"/api/jobs/{job.id}",
        json={"landmark": None, "work_date": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["landmark"] is None
    assert cleared.json()["work_date"] is None

    # Explicit null on non-nullable fields or unexpected status field -> 422
    assert (await client.patch(f"/api/jobs/{job.id}", json={"area_id": None})).status_code == 422
    assert (await client.patch(f"/api/jobs/{job.id}", json={"pay_amount": None})).status_code == 422
    assert (await client.patch(f"/api/jobs/{job.id}", json={"status": "filled"})).status_code == 422

    # Explicitly sending a past work_date on PATCH -> 422
    assert (
        await client.patch(
            f"/api/jobs/{job.id}",
            json={"work_date": past_work_date.isoformat()},
        )
    ).status_code == 422

    # Mod can edit as well -> 200
    set_auth_cookie(client, mod)
    mod_edit = await client.patch(f"/api/jobs/{job.id}", json={"pay_amount": 1100})
    assert mod_edit.status_code == 200
    assert mod_edit.json()["pay_display"] == "৳ 1,100 / day"

    # Author marks job as filled (idempotent), moves from status=open to status=filled
    set_auth_cookie(client, author)
    filled1 = await client.post(f"/api/jobs/{job.id}/fill")
    filled2 = await client.post(f"/api/jobs/{job.id}/fill")
    assert filled1.status_code == 200
    assert filled2.status_code == 200
    assert filled1.json()["status"] == "filled"

    clear_auth_cookie(client)
    open_ids = [j["id"] for j in (await client.get("/api/jobs", params={"status": "open"})).json()["items"]]
    filled_ids = [j["id"] for j in (await client.get("/api/jobs", params={"status": "filled"})).json()["items"]]
    assert str(job.id) not in open_ids
    assert str(job.id) in filled_ids
    assert (await client.get(f"/api/jobs/{job.id}")).json()["status"] == "filled"

    # Author soft-deletes -> status=removed (row still exists in DB!)
    set_auth_cookie(client, author)
    deleted = await client.delete(f"/api/jobs/{job.id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"ok": True, "id": str(job.id), "status": "removed"}

    stored = await db_session.scalar(
        select(JobPost).where(JobPost.id == job.id).execution_options(populate_existing=True)
    )
    assert stored is not None
    assert stored.status == JobPostStatus.REMOVED

    # Author cannot edit or fill a removed post -> 409
    assert (await client.patch(f"/api/jobs/{job.id}", json={"title": "Too late"})).status_code == 409
    assert (await client.post(f"/api/jobs/{job.id}/fill")).status_code == 409

    # Guest & unrelated user get 404 on removed job; author and mod get 200
    clear_auth_cookie(client)
    assert (await client.get(f"/api/jobs/{job.id}")).status_code == 404
    set_auth_cookie(client, other_user)
    assert (await client.get(f"/api/jobs/{job.id}")).status_code == 404
    set_auth_cookie(client, author)
    assert (await client.get(f"/api/jobs/{job.id}")).status_code == 200
    set_auth_cookie(client, mod)
    assert (await client.get(f"/api/jobs/{job.id}")).status_code == 200
