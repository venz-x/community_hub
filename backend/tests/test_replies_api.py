from datetime import timedelta
from uuid import uuid4

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import JobPostStatus, PayUnit, UserRole
from app.core.query_utils import utcnow
from app.models.area import Area
from app.models.job_post import JobPost
from tests.conftest import clear_auth_cookie, make_user, set_auth_cookie


async def _create_job(
    db_session: AsyncSession,
    *,
    author_id,
    area_id: int,
    is_negotiable: bool = True,
    status: JobPostStatus = JobPostStatus.OPEN,
    expires_at=None,
) -> JobPost:
    job = JobPost(
        title="Replyable Dhaka job post",
        description="Need experienced helper for half-day moving work in Mirpur.",
        category="Moving / Loading",
        area_id=area_id,
        pay_amount=1000,
        pay_unit=PayUnit.DAY,
        is_negotiable=is_negotiable,
        contact_phone="+8801711000001",
        show_phone_publicly=False,
        status=status,
        expires_at=expires_at or (utcnow() + timedelta(days=5)),
        author_id=author_id,
    )
    db_session.add(job)
    await db_session.commit()
    await db_session.refresh(job)
    return job


async def test_reply_phone_privacy_matrix_and_zero_pii_leak(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    author = await make_user(db_session, role=UserRole.USER, name="Job Author")
    worker = await make_user(
        db_session,
        role=UserRole.USER,
        name="Worker Karim",
        email="secret-worker-email@gmail.com",
        sub="secret-worker-sub-123",
    )
    stranger = await make_user(db_session, role=UserRole.USER, name="Other User")
    mod = await make_user(db_session, role=UserRole.MOD, name="Mod User")
    admin = await make_user(db_session, role=UserRole.ADMIN, name="Admin User")

    job = await _create_job(db_session, author_id=author.id, area_id=mirpur.id, is_negotiable=True)

    # Worker creates reply
    set_auth_cookie(client, worker)
    created = await client.post(
        f"/api/jobs/{job.id}/replies",
        json={
            "display_name": "Karim + 1 helper",
            "phone": "01712-345 678",
            "note": "Can arrive at 8 AM",
            "agrees_to_pay": True,
        },
    )
    assert created.status_code == 201
    created_body = created.json()
    assert created_body["phone"] == "+8801712345678"
    assert created_body["contact_links"]["tel"] == "tel:+8801712345678"
    assert created_body["is_mine"] is True
    assert created_body["can_manage"] is True

    # 1. Guest -> phone & contact_links MUST be None
    clear_auth_cookie(client)
    guest_resp = await client.get(f"/api/jobs/{job.id}/replies")
    assert guest_resp.status_code == 200
    assert guest_resp.json()["total"] == 1
    guest_item = guest_resp.json()["items"][0]
    assert guest_item["phone"] is None
    assert guest_item["contact_links"] is None
    assert guest_item["is_mine"] is False
    assert guest_item["can_manage"] is False
    assert guest_item["worker_name"] == "Worker Karim"
    assert "secret-worker-email@gmail.com" not in guest_resp.text
    assert "secret-worker-sub-123" not in guest_resp.text
    assert "+8801712345678" not in guest_resp.text

    # 2. Unrelated signed-in user -> phone & contact_links MUST be None
    set_auth_cookie(client, stranger)
    stranger_resp = await client.get(f"/api/jobs/{job.id}/replies")
    assert stranger_resp.status_code == 200
    stranger_item = stranger_resp.json()["items"][0]
    assert stranger_item["phone"] is None
    assert stranger_item["contact_links"] is None
    assert stranger_item["is_mine"] is False
    assert stranger_item["can_manage"] is False

    # 3. Reply owner, job author, mod, admin -> phone & contact_links visible
    for viewer, exp_mine, exp_manage in (
        (worker, True, True),
        (author, False, False),
        (mod, False, True),
        (admin, False, True),
    ):
        set_auth_cookie(client, viewer)
        resp = await client.get(f"/api/jobs/{job.id}/replies")
        assert resp.status_code == 200
        item = resp.json()["items"][0]
        assert item["phone"] == "+8801712345678"
        assert item["contact_links"]["whatsapp"] == "https://wa.me/8801712345678"
        assert item["is_mine"] is exp_mine
        assert item["can_manage"] is exp_manage
        assert "secret-worker-email@gmail.com" not in resp.text
        assert "secret-worker-sub-123" not in resp.text


async def test_create_reply_auth_status_pay_rules_and_duplicate_checks(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    author = await make_user(db_session, role=UserRole.USER)
    worker = await make_user(db_session, role=UserRole.USER)
    banned = await make_user(db_session, role=UserRole.USER, is_banned=True)

    fixed_job = await _create_job(db_session, author_id=author.id, area_id=mirpur.id, is_negotiable=False)
    neg_job = await _create_job(db_session, author_id=author.id, area_id=mirpur.id, is_negotiable=True)
    filled_job = await _create_job(
        db_session, author_id=author.id, area_id=mirpur.id, status=JobPostStatus.FILLED
    )
    expired_job = await _create_job(
        db_session,
        author_id=author.id,
        area_id=mirpur.id,
        status=JobPostStatus.OPEN,
        expires_at=utcnow() - timedelta(minutes=5),
    )
    removed_job = await _create_job(
        db_session, author_id=author.id, area_id=mirpur.id, status=JobPostStatus.REMOVED
    )

    valid_payload = {"display_name": "Hasan Worker", "phone": "01812345678", "agrees_to_pay": True}

    # Guest -> 401; Banned -> 403
    assert (await client.post(f"/api/jobs/{fixed_job.id}/replies", json=valid_payload)).status_code == 401
    set_auth_cookie(client, banned)
    assert (await client.post(f"/api/jobs/{fixed_job.id}/replies", json=valid_payload)).status_code == 403

    # Author replying to own job -> 400; removed job for author -> 409
    set_auth_cookie(client, author)
    assert (await client.post(f"/api/jobs/{fixed_job.id}/replies", json=valid_payload)).status_code == 400
    assert (await client.post(f"/api/jobs/{removed_job.id}/replies", json=valid_payload)).status_code == 409

    # Worker status & missing checks
    set_auth_cookie(client, worker)
    assert (await client.post(f"/api/jobs/{uuid4()}/replies", json=valid_payload)).status_code == 404
    assert (await client.post(f"/api/jobs/{removed_job.id}/replies", json=valid_payload)).status_code == 404
    assert (await client.get(f"/api/jobs/{removed_job.id}/replies")).status_code == 404
    assert (await client.post(f"/api/jobs/{filled_job.id}/replies", json=valid_payload)).status_code == 409
    assert (await client.post(f"/api/jobs/{expired_job.id}/replies", json=valid_payload)).status_code == 409

    # Invalid & Unicode phone -> 422
    assert (
        await client.post(f"/api/jobs/{fixed_job.id}/replies", json={**valid_payload, "phone": "01112345678"})
    ).status_code == 422
    assert (
        await client.post(f"/api/jobs/{fixed_job.id}/replies", json={**valid_payload, "phone": "০১৭১২৩৪৫৬৭৮"})
    ).status_code == 422

    # Non-negotiable job counter-offer rules -> 422
    assert (
        await client.post(
            f"/api/jobs/{fixed_job.id}/replies",
            json={**valid_payload, "agrees_to_pay": False, "counter_amount": 1200},
        )
    ).status_code == 422
    assert (
        await client.post(
            f"/api/jobs/{fixed_job.id}/replies",
            json={**valid_payload, "agrees_to_pay": True, "counter_amount": 1200},
        )
    ).status_code == 422

    # Negotiable job counter-offer rules
    assert (
        await client.post(
            f"/api/jobs/{neg_job.id}/replies",
            json={**valid_payload, "agrees_to_pay": True, "counter_amount": 1200},
        )
    ).status_code == 422
    assert (
        await client.post(
            f"/api/jobs/{neg_job.id}/replies",
            json={**valid_payload, "agrees_to_pay": False, "counter_amount": None},
        )
    ).status_code == 422

    # Valid counter-offer on negotiable job -> 201
    ok = await client.post(
        f"/api/jobs/{neg_job.id}/replies",
        json={**valid_payload, "agrees_to_pay": False, "counter_amount": 1200},
    )
    assert ok.status_code == 201
    assert ok.json()["agrees_to_pay"] is False
    assert ok.json()["counter_amount"] == 1200

    # Duplicate reply by same worker -> 409
    dup = await client.post(f"/api/jobs/{neg_job.id}/replies", json=valid_payload)
    assert dup.status_code == 409


async def test_patch_delete_reply_count_and_reapply_workflow(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    author = await make_user(db_session, role=UserRole.USER)
    worker = await make_user(db_session, role=UserRole.USER)
    other = await make_user(db_session, role=UserRole.USER)
    mod = await make_user(db_session, role=UserRole.MOD)

    job = await _create_job(db_session, author_id=author.id, area_id=mirpur.id, is_negotiable=True)

    # Initial job reply_count == 0
    assert (await client.get(f"/api/jobs/{job.id}")).json()["reply_count"] == 0

    # Worker posts reply -> reply_count increments to 1
    set_auth_cookie(client, worker)
    created = await client.post(
        f"/api/jobs/{job.id}/replies",
        json={
            "display_name": "Rahim Worker",
            "phone": "01912345678",
            "note": "Initial note",
            "agrees_to_pay": False,
            "counter_amount": 1300,
        },
    )
    assert created.status_code == 201
    reply_id = created.json()["id"]
    assert (await client.get(f"/api/jobs/{job.id}")).json()["reply_count"] == 1

    # PATCH is owner-only (job author, other user, and mod get 403)
    for forbidden in (author, other, mod):
        set_auth_cookie(client, forbidden)
        assert (
            await client.patch(f"/api/replies/{reply_id}", json={"note": "Not allowed"})
        ).status_code == 403

    # Owner PATCH: merged pay validation, explicit null rejection on required, null-clearing on optional
    set_auth_cookie(client, worker)
    assert (await client.patch(f"/api/replies/{reply_id}", json={"display_name": None})).status_code == 422
    assert (await client.patch(f"/api/replies/{reply_id}", json={"agrees_to_pay": True})).status_code == 422

    # Switch to agreeing to pay AND clearing counter_amount + note with explicit null -> 200
    updated = await client.patch(
        f"/api/replies/{reply_id}",
        json={"agrees_to_pay": True, "counter_amount": None, "note": None},
    )
    assert updated.status_code == 200
    assert updated.json()["agrees_to_pay"] is True
    assert updated.json()["counter_amount"] is None
    assert updated.json()["note"] is None

    # DELETE blocked for other user and job author -> 403
    for forbidden in (other, author):
        set_auth_cookie(client, forbidden)
        assert (await client.delete(f"/api/replies/{reply_id}")).status_code == 403

    # Owner deletes reply -> 200, reply_count decrements to 0, worker can re-apply
    set_auth_cookie(client, worker)
    deleted = await client.delete(f"/api/replies/{reply_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"ok": True, "id": reply_id, "status": "deleted"}
    assert (await client.get(f"/api/jobs/{job.id}")).json()["reply_count"] == 0

    reapplied = await client.post(
        f"/api/jobs/{job.id}/replies",
        json={"display_name": "Rahim Again", "phone": "01912345678", "agrees_to_pay": True},
    )
    assert reapplied.status_code == 201
    reapplied_id = reapplied.json()["id"]
    assert (await client.get(f"/api/jobs/{job.id}")).json()["reply_count"] == 1

    # Mod can delete a reply -> 200
    set_auth_cookie(client, mod)
    assert (await client.delete(f"/api/replies/{reapplied_id}")).status_code == 200
    assert (await client.get(f"/api/jobs/{job.id}")).json()["reply_count"] == 0

    # Editing a reply when parent job becomes filled -> 409
    set_auth_cookie(client, worker)
    third = await client.post(
        f"/api/jobs/{job.id}/replies",
        json={"display_name": "Rahim Third", "phone": "01912345678", "agrees_to_pay": True},
    )
    third_id = third.json()["id"]
    job.status = JobPostStatus.FILLED
    await db_session.commit()
    assert (await client.patch(f"/api/replies/{third_id}", json={"note": "Too late"})).status_code == 409
