from uuid import uuid4

from fastapi import HTTPException
from httpx import AsyncClient
import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes.admin import ensure_not_last_active_admin
from app.core.constants import (
    JobPostStatus,
    PayUnit,
    ReportStatus,
    ReportTargetType,
    UserRole,
    WorkerHubStatus,
)
from app.models.area import Area
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from app.models.report import Report
from app.models.user import User
from app.models.worker_hub import WorkerHub
from tests.conftest import clear_auth_cookie, make_user, set_auth_cookie


async def test_admin_reports_queue_batch_summaries_and_atomic_resolution(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    regular = await make_user(
        db_session,
        role=UserRole.USER,
        name="Reporter Karim",
        email="reporter.karim@gmail.com",
        sub="secret-reporter-sub-001",
    )
    mod = await make_user(db_session, role=UserRole.MOD, name="Mod Farhana")
    admin = await make_user(db_session, role=UserRole.ADMIN, name="Admin Tariq")

    job = JobPost(
        title="Reported Job Post",
        description="Job post flagged for moderation review.",
        category="Cleaning",
        area_id=mirpur.id,
        pay_amount=900,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801712000001",
        status=JobPostStatus.OPEN,
        author_id=regular.id,
    )
    hub = WorkerHub(
        name="Reported Worker Hub",
        area_id=mirpur.id,
        skills=["Cleaning"],
        coordinator_name="Hub Coord",
        coordinator_phone="+8801712000002",
        status=WorkerHubStatus.ACTIVE,
        created_by=admin.id,
    )
    db_session.add_all([job, hub])
    await db_session.flush()

    reply = JobReply(
        job_post_id=job.id,
        worker_id=mod.id,
        display_name="Reported Reply",
        phone="+8801812000001",
        agrees_to_pay=True,
    )
    db_session.add(reply)
    await db_session.flush()

    rep_job = Report(
        target_type=ReportTargetType.JOB_POST,
        target_id=job.id,
        reporter_id=regular.id,
        reason="Misleading wage info",
        status=ReportStatus.OPEN,
    )
    rep_hub = Report(
        target_type=ReportTargetType.WORKER_HUB,
        target_id=hub.id,
        reporter_id=regular.id,
        reason="Coordinator no longer active",
        status=ReportStatus.OPEN,
    )
    rep_reply = Report(
        target_type=ReportTargetType.JOB_REPLY,
        target_id=reply.id,
        reporter_id=regular.id,
        reason="Abusive reply message",
        status=ReportStatus.OPEN,
    )
    rep_missing = Report(
        target_type=ReportTargetType.JOB_REPLY,
        target_id=uuid4(),
        reporter_id=regular.id,
        reason="Target already deleted earlier",
        status=ReportStatus.OPEN,
    )
    db_session.add_all([rep_job, rep_hub, rep_reply, rep_missing])
    await db_session.commit()

    # RBAC on GET /api/admin/reports
    clear_auth_cookie(client)
    assert (await client.get("/api/admin/reports")).status_code == 401
    set_auth_cookie(client, regular)
    assert (await client.get("/api/admin/reports")).status_code == 403

    # Mod lists open reports with batch target summaries and zero google_sub
    set_auth_cookie(client, mod)
    list_resp = await client.get("/api/admin/reports")
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 4
    assert "secret-reporter-sub-001" not in list_resp.text

    by_id = {item["id"]: item for item in list_resp.json()["items"]}
    assert by_id[str(rep_job.id)]["target_summary"] == {
        "label": "Reported Job Post",
        "status": "open",
        "parent_job_id": str(job.id),
    }
    assert by_id[str(rep_hub.id)]["target_summary"] == {
        "label": "Reported Worker Hub",
        "status": "active",
        "parent_job_id": None,
    }
    assert by_id[str(rep_reply.id)]["target_summary"] == {
        "label": "Reported Reply",
        "status": "active",
        "parent_job_id": str(job.id),
    }
    assert by_id[str(rep_missing.id)]["target_summary"] is None

    # dismissed + remove_target=True -> 422
    assert (
        await client.patch(
            f"/api/admin/reports/{rep_job.id}",
            json={"status": "dismissed", "remove_target": True},
        )
    ).status_code == 422

    # Missing report -> 404
    assert (
        await client.patch(
            f"/api/admin/reports/{uuid4()}",
            json={"status": "dismissed", "remove_target": False},
        )
    ).status_code == 404

    # Atomic resolve + remove_target for job_post, worker_hub, job_reply, and already-deleted target
    res_job = await client.patch(
        f"/api/admin/reports/{rep_job.id}",
        json={"status": "resolved", "remove_target": True},
    )
    assert res_job.status_code == 200
    assert res_job.json()["status"] == "resolved"
    assert res_job.json()["resolved_by_name"] == "Mod Farhana"
    assert res_job.json()["target_summary"]["status"] == "removed"

    # Re-resolving already processed report -> 409
    assert (
        await client.patch(
            f"/api/admin/reports/{rep_job.id}",
            json={"status": "dismissed", "remove_target": False},
        )
    ).status_code == 409

    res_hub = await client.patch(
        f"/api/admin/reports/{rep_hub.id}",
        json={"status": "resolved", "remove_target": True},
    )
    assert res_hub.status_code == 200
    assert res_hub.json()["target_summary"]["status"] == "inactive"

    res_reply = await client.patch(
        f"/api/admin/reports/{rep_reply.id}",
        json={"status": "resolved", "remove_target": True},
    )
    assert res_reply.status_code == 200
    assert res_reply.json()["target_summary"] is None
    assert (await db_session.scalar(select(JobReply).where(JobReply.id == reply.id))) is None

    # Already-deleted target handled gracefully -> 200
    res_missing = await client.patch(
        f"/api/admin/reports/{rep_missing.id}",
        json={"status": "resolved", "remove_target": True},
    )
    assert res_missing.status_code == 200
    assert res_missing.json()["target_summary"] is None


async def test_admin_users_rbac_role_ban_self_guards_and_last_admin_guard(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    regular = await make_user(
        db_session,
        role=UserRole.USER,
        name="Target Worker",
        email="target.worker@gmail.com",
        sub="secret-target-sub-777",
    )
    mod = await make_user(db_session, role=UserRole.MOD, name="Staff Mod")
    admin = await make_user(db_session, role=UserRole.ADMIN, name="Super Admin")

    # RBAC on /api/admin/users: guest 401, user 403, mod 403, admin 200
    clear_auth_cookie(client)
    assert (await client.get("/api/admin/users")).status_code == 401
    set_auth_cookie(client, regular)
    assert (await client.get("/api/admin/users")).status_code == 403
    set_auth_cookie(client, mod)
    assert (await client.get("/api/admin/users")).status_code == 403

    set_auth_cookie(client, admin)
    users_resp = await client.get("/api/admin/users", params={"q": "target.worker"})
    assert users_resp.status_code == 200
    assert users_resp.json()["total"] == 1
    assert users_resp.json()["items"][0]["email"] == "target.worker@gmail.com"
    assert "secret-target-sub-777" not in users_resp.text

    # Escaped LIKE on q
    assert (await client.get("/api/admin/users", params={"q": "%"})).json()["total"] == 0

    # Missing user -> 404
    assert (await client.patch(f"/api/admin/users/{uuid4()}/role", json={"role": "mod"})).status_code == 404
    assert (await client.patch(f"/api/admin/users/{uuid4()}/ban", json={"is_banned": True})).status_code == 404

    # Self-guards -> 400
    assert (
        await client.patch(f"/api/admin/users/{admin.id}/role", json={"role": "user"})
    ).status_code == 400
    assert (
        await client.patch(f"/api/admin/users/{admin.id}/ban", json={"is_banned": True})
    ).status_code == 400

    # Promote regular user to mod and ban them -> 200 & immediate effect on /api/auth/me
    promoted = await client.patch(
        f"/api/admin/users/{regular.id}/role",
        json={"role": "mod"},
    )
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "mod"

    banned = await client.patch(
        f"/api/admin/users/{regular.id}/ban",
        json={"is_banned": True},
    )
    assert banned.status_code == 200
    assert banned.json()["is_banned"] is True

    set_auth_cookie(client, regular)
    assert (await client.get("/api/auth/me")).status_code == 403

    # Unban restores access with live mod role
    set_auth_cookie(client, admin)
    assert (
        await client.patch(f"/api/admin/users/{regular.id}/ban", json={"is_banned": False})
    ).status_code == 200
    set_auth_cookie(client, regular)
    me_after = await client.get("/api/auth/me")
    assert me_after.status_code == 200
    assert me_after.json()["role"] == "mod"

    # Direct unit verification of last-active-admin guard (count <= 1 -> 409)
    await db_session.execute(
        update(User).where(User.id != admin.id, User.role == UserRole.ADMIN).values(is_banned=True)
    )
    await db_session.flush()
    with pytest.raises(HTTPException) as exc_info:
        await ensure_not_last_active_admin(db_session, detail="Cannot demote the last active admin.")
    assert exc_info.value.status_code == 409
