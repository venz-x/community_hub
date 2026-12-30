from uuid import uuid4

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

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
from app.models.worker_hub import WorkerHub
from tests.conftest import make_user, set_auth_cookie


async def test_create_report_targets_duplicates_reopen_and_hidden_item_404(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    reporter = await make_user(db_session, role=UserRole.USER)
    poster = await make_user(db_session, role=UserRole.USER)
    worker = await make_user(db_session, role=UserRole.USER)
    banned = await make_user(db_session, role=UserRole.USER, is_banned=True)
    admin = await make_user(db_session, role=UserRole.ADMIN)

    open_job = JobPost(
        title="Visible job to report",
        description="Job post used for report API testing.",
        category="Cleaning",
        area_id=mirpur.id,
        pay_amount=800,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801710000001",
        status=JobPostStatus.OPEN,
        author_id=poster.id,
    )
    removed_job = JobPost(
        title="Removed job hidden from reporters",
        description="Removed job post that non-staff should not confirm.",
        category="Cleaning",
        area_id=mirpur.id,
        pay_amount=800,
        pay_unit=PayUnit.DAY,
        contact_phone="+8801710000002",
        status=JobPostStatus.REMOVED,
        author_id=poster.id,
    )
    active_hub = WorkerHub(
        name="Visible Worker Hub",
        area_id=mirpur.id,
        skills=["Cleaning"],
        coordinator_name="Coord One",
        coordinator_phone="+8801710000003",
        status=WorkerHubStatus.ACTIVE,
        created_by=admin.id,
    )
    inactive_hub = WorkerHub(
        name="Inactive Worker Hub",
        area_id=mirpur.id,
        skills=["Cleaning"],
        coordinator_name="Coord Two",
        coordinator_phone="+8801710000004",
        status=WorkerHubStatus.INACTIVE,
        created_by=admin.id,
    )
    db_session.add_all([open_job, removed_job, active_hub, inactive_hub])
    await db_session.flush()

    visible_reply = JobReply(
        job_post_id=open_job.id,
        worker_id=worker.id,
        display_name="Visible Reply",
        phone="+8801810000001",
        agrees_to_pay=True,
    )
    hidden_reply = JobReply(
        job_post_id=removed_job.id,
        worker_id=worker.id,
        display_name="Reply Under Removed Job",
        phone="+8801810000002",
        agrees_to_pay=True,
    )
    db_session.add_all([visible_reply, hidden_reply])
    await db_session.commit()

    # Guest -> 401; Banned -> 403
    sample_payload = {
        "target_type": "job_post",
        "target_id": str(open_job.id),
        "reason": "Suspicious duplicate listing",
    }
    assert (await client.post("/api/reports", json=sample_payload)).status_code == 401
    set_auth_cookie(client, banned)
    assert (await client.post("/api/reports", json=sample_payload)).status_code == 403

    set_auth_cookie(client, reporter)

    # Reason too short -> 422
    assert (
        await client.post("/api/reports", json={**sample_payload, "reason": "bad"})
    ).status_code == 422

    # Missing UUID -> 404
    assert (
        await client.post("/api/reports", json={**sample_payload, "target_id": str(uuid4())})
    ).status_code == 404

    # Non-staff cannot report hidden items -> 404 (removed job, inactive hub, reply on removed job)
    assert (
        await client.post(
            "/api/reports",
            json={"target_type": "job_post", "target_id": str(removed_job.id), "reason": "Hidden job check"},
        )
    ).status_code == 404
    assert (
        await client.post(
            "/api/reports",
            json={"target_type": "worker_hub", "target_id": str(inactive_hub.id), "reason": "Hidden hub check"},
        )
    ).status_code == 404
    assert (
        await client.post(
            "/api/reports",
            json={"target_type": "job_reply", "target_id": str(hidden_reply.id), "reason": "Hidden reply check"},
        )
    ).status_code == 404

    # Valid reports on all 3 visible target types -> 201
    r_job = await client.post("/api/reports", json=sample_payload)
    assert r_job.status_code == 201
    assert r_job.json()["status"] == "open"
    r_job_id = r_job.json()["id"]

    r_hub = await client.post(
        "/api/reports",
        json={"target_type": "worker_hub", "target_id": str(active_hub.id), "reason": "Phone number unreachable"},
    )
    assert r_hub.status_code == 201

    r_reply = await client.post(
        "/api/reports",
        json={"target_type": "job_reply", "target_id": str(visible_reply.id), "reason": "Spam reply note"},
    )
    assert r_reply.status_code == 201

    # Duplicate open report by same user on same target -> 409
    dup = await client.post("/api/reports", json=sample_payload)
    assert dup.status_code == 409

    # After resolving the first report, reporter can submit a new report -> 201
    stored_report = await db_session.scalar(
        select(Report).where(Report.id == r_job_id)
    )
    assert stored_report is not None
    stored_report.status = ReportStatus.DISMISSED
    await db_session.commit()

    reopened = await client.post("/api/reports", json=sample_payload)
    assert reopened.status_code == 201
    assert reopened.json()["target_type"] == ReportTargetType.JOB_POST.value
