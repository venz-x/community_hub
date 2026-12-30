from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.routes.jobs import effective_job_status
from app.core.constants import (
    JobPostStatus,
    ReportStatus,
    ReportTargetType,
    UserRole,
    WorkerHubStatus,
)
from app.core.deps import require_admin, require_mod_or_admin
from app.core.query_utils import escape_like, total_pages, utcnow
from app.db.session import get_db
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from app.models.report import Report
from app.models.user import User
from app.models.worker_hub import WorkerHub
from app.schemas.admin import (
    AdminReportListResponse,
    AdminReportOut,
    AdminUserListResponse,
    AdminUserOut,
    ReportResolveUpdate,
    ReportTargetSummary,
    UserBanUpdate,
    UserRoleUpdate,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])


async def _batch_load_target_summaries(
    db: AsyncSession,
    reports: list[Report],
    now: datetime,
) -> dict[tuple[ReportTargetType, UUID], ReportTargetSummary | None]:
    job_ids = {
        r.target_id for r in reports if r.target_type == ReportTargetType.JOB_POST
    }
    hub_ids = {
        r.target_id for r in reports if r.target_type == ReportTargetType.WORKER_HUB
    }
    reply_ids = {
        r.target_id for r in reports if r.target_type == ReportTargetType.JOB_REPLY
    }

    summaries: dict[tuple[ReportTargetType, UUID], ReportTargetSummary | None] = {}

    if job_ids:
        jobs = (
            await db.scalars(
                select(JobPost)
                .where(JobPost.id.in_(job_ids))
                .execution_options(populate_existing=True)
            )
        ).all()
        for job in jobs:
            summaries[(ReportTargetType.JOB_POST, job.id)] = ReportTargetSummary(
                label=job.title,
                status=effective_job_status(job, now).value,
                parent_job_id=str(job.id),
            )

    if hub_ids:
        hubs = (
            await db.scalars(
                select(WorkerHub)
                .where(WorkerHub.id.in_(hub_ids))
                .execution_options(populate_existing=True)
            )
        ).all()
        for hub in hubs:
            summaries[(ReportTargetType.WORKER_HUB, hub.id)] = ReportTargetSummary(
                label=hub.name,
                status=hub.status.value,
                parent_job_id=None,
            )

    if reply_ids:
        replies = (
            await db.scalars(
                select(JobReply)
                .where(JobReply.id.in_(reply_ids))
                .execution_options(populate_existing=True)
            )
        ).all()
        for reply in replies:
            summaries[(ReportTargetType.JOB_REPLY, reply.id)] = ReportTargetSummary(
                label=reply.display_name,
                status="active",
                parent_job_id=str(reply.job_post_id),
            )

    return summaries


async def ensure_not_last_active_admin(
    db: AsyncSession,
    *,
    detail: str,
) -> None:
    active_admin_ids = (
        await db.scalars(
            select(User.id)
            .where(User.role == UserRole.ADMIN, User.is_banned.is_(False))
            .with_for_update()
        )
    ).all()
    if len(active_admin_ids) <= 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=detail,
        )


@router.get("/reports", response_model=AdminReportListResponse)
async def list_admin_reports(
    report_status: Literal["open", "resolved", "dismissed", "all"] = Query(
        default="open",
        alias="status",
    ),
    target_type: ReportTargetType | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _staff: User = Depends(require_mod_or_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminReportListResponse:
    now = utcnow()
    conditions = []
    if report_status != "all":
        conditions.append(Report.status == ReportStatus(report_status))
    if target_type is not None:
        conditions.append(Report.target_type == target_type)

    total = (
        await db.scalar(select(func.count(Report.id)).where(*conditions))
        or 0
    )

    reporter = aliased(User)
    resolver = aliased(User)
    offset = (page - 1) * page_size
    rows = (
        await db.execute(
            select(
                Report,
                reporter.name.label("reporter_name"),
                reporter.email.label("reporter_email"),
                resolver.name.label("resolved_by_name"),
            )
            .join(reporter, Report.reporter_id == reporter.id)
            .outerjoin(resolver, Report.resolved_by == resolver.id)
            .where(*conditions)
            .order_by(Report.created_at.desc(), Report.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    ).all()

    report_models = [row[0] for row in rows]
    summaries = await _batch_load_target_summaries(db, report_models, now)

    items = [
        AdminReportOut(
            id=report.id,
            target_type=report.target_type,
            target_id=report.target_id,
            target_summary=summaries.get((report.target_type, report.target_id)),
            reporter_id=report.reporter_id,
            reporter_name=reporter_name,
            reporter_email=reporter_email,
            reason=report.reason,
            status=report.status,
            resolved_by=report.resolved_by,
            resolved_by_name=resolved_by_name,
            created_at=report.created_at,
            updated_at=report.updated_at,
        )
        for report, reporter_name, reporter_email, resolved_by_name in rows
    ]

    return AdminReportListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=total_pages(total, page_size),
    )


@router.patch("/reports/{report_id}", response_model=AdminReportOut)
async def resolve_admin_report(
    report_id: UUID,
    payload: ReportResolveUpdate,
    current_user: User = Depends(require_mod_or_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminReportOut:
    if payload.remove_target and payload.status == "dismissed":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cannot remove target when dismissing a report.",
        )

    reporter = aliased(User)
    row = (
        await db.execute(
            select(
                Report,
                reporter.name.label("reporter_name"),
                reporter.email.label("reporter_email"),
            )
            .join(reporter, Report.reporter_id == reporter.id)
            .where(Report.id == report_id)
            .execution_options(populate_existing=True)
        )
    ).first()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )

    report, reporter_name, reporter_email = row
    if report.status != ReportStatus.OPEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This report has already been processed.",
        )

    now = utcnow()
    if payload.remove_target and payload.status == "resolved":
        if report.target_type == ReportTargetType.JOB_POST:
            job = await db.scalar(
                select(JobPost)
                .where(JobPost.id == report.target_id)
                .execution_options(populate_existing=True)
            )
            if job is not None:
                job.status = JobPostStatus.REMOVED
                job.updated_at = now
        elif report.target_type == ReportTargetType.WORKER_HUB:
            hub = await db.scalar(
                select(WorkerHub)
                .where(WorkerHub.id == report.target_id)
                .execution_options(populate_existing=True)
            )
            if hub is not None:
                hub.status = WorkerHubStatus.INACTIVE
                hub.updated_at = now
        elif report.target_type == ReportTargetType.JOB_REPLY:
            reply = await db.scalar(
                select(JobReply)
                .where(JobReply.id == report.target_id)
                .execution_options(populate_existing=True)
            )
            if reply is not None:
                await db.delete(reply)

    report.status = ReportStatus(payload.status)
    report.resolved_by = current_user.id
    report.updated_at = now
    await db.commit()
    await db.refresh(report)

    summaries = await _batch_load_target_summaries(db, [report], now)
    return AdminReportOut(
        id=report.id,
        target_type=report.target_type,
        target_id=report.target_id,
        target_summary=summaries.get((report.target_type, report.target_id)),
        reporter_id=report.reporter_id,
        reporter_name=reporter_name,
        reporter_email=reporter_email,
        reason=report.reason,
        status=report.status,
        resolved_by=report.resolved_by,
        resolved_by_name=current_user.name,
        created_at=report.created_at,
        updated_at=report.updated_at,
    )


@router.get("/users", response_model=AdminUserListResponse)
async def list_admin_users(
    q: str | None = Query(default=None),
    role: UserRole | None = Query(default=None),
    is_banned: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserListResponse:
    conditions = []
    if q is not None and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        conditions.append(
            or_(
                User.name.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
            )
        )
    if role is not None:
        conditions.append(User.role == role)
    if is_banned is not None:
        conditions.append(User.is_banned.is_(is_banned))

    total = (
        await db.scalar(select(func.count(User.id)).where(*conditions))
        or 0
    )

    offset = (page - 1) * page_size
    users = (
        await db.scalars(
            select(User)
            .where(*conditions)
            .order_by(User.created_at.desc(), User.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    ).all()

    return AdminUserListResponse(
        items=[AdminUserOut.model_validate(user) for user in users],
        total=total,
        page=page,
        page_size=page_size,
        pages=total_pages(total, page_size),
    )


@router.patch("/users/{user_id}/role", response_model=AdminUserOut)
async def update_user_role(
    user_id: UUID,
    payload: UserRoleUpdate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserOut:
    target = await db.scalar(
        select(User).where(User.id == user_id).execution_options(populate_existing=True)
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if target.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own role.",
        )

    if (
        target.role == UserRole.ADMIN
        and not target.is_banned
        and payload.role != UserRole.ADMIN
    ):
        await ensure_not_last_active_admin(
            db,
            detail="Cannot demote the last active admin.",
        )

    target.role = payload.role
    target.updated_at = utcnow()
    await db.commit()
    await db.refresh(target)
    return AdminUserOut.model_validate(target)


@router.patch("/users/{user_id}/ban", response_model=AdminUserOut)
async def update_user_ban(
    user_id: UUID,
    payload: UserBanUpdate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserOut:
    target = await db.scalar(
        select(User).where(User.id == user_id).execution_options(populate_existing=True)
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if target.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot ban your own account.",
        )

    if (
        target.role == UserRole.ADMIN
        and not target.is_banned
        and payload.is_banned is True
    ):
        await ensure_not_last_active_admin(
            db,
            detail="Cannot ban the last active admin.",
        )

    target.is_banned = payload.is_banned
    target.updated_at = utcnow()
    await db.commit()
    await db.refresh(target)
    return AdminUserOut.model_validate(target)
