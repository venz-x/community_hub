from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import (
    JobPostStatus,
    ReportStatus,
    ReportTargetType,
    UserRole,
    WorkerHubStatus,
)
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from app.models.report import Report
from app.models.user import User
from app.models.worker_hub import WorkerHub
from app.schemas.report import ReportCreate, ReportOut

router = APIRouter(prefix="/api/reports", tags=["reports"])


async def _ensure_report_target_visible(
    db: AsyncSession,
    *,
    target_type: ReportTargetType,
    target_id,
    is_staff: bool,
) -> None:
    if target_type == ReportTargetType.JOB_POST:
        job_status = await db.scalar(
            select(JobPost.status).where(JobPost.id == target_id)
        )
        if job_status is None or (not is_staff and job_status == JobPostStatus.REMOVED):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Reported item not found.",
            )
        return

    if target_type == ReportTargetType.WORKER_HUB:
        hub_status = await db.scalar(
            select(WorkerHub.status).where(WorkerHub.id == target_id)
        )
        if hub_status is None or (
            not is_staff and hub_status == WorkerHubStatus.INACTIVE
        ):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Reported item not found.",
            )
        return

    if target_type == ReportTargetType.JOB_REPLY:
        parent_job_status = await db.scalar(
            select(JobPost.status)
            .join(JobReply, JobReply.job_post_id == JobPost.id)
            .where(JobReply.id == target_id)
        )
        if parent_job_status is None or (
            not is_staff and parent_job_status == JobPostStatus.REMOVED
        ):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Reported item not found.",
            )
        return


@router.post("", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
async def create_report(
    payload: ReportCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReportOut:
    is_staff = current_user.role in (UserRole.MOD, UserRole.ADMIN)
    await _ensure_report_target_visible(
        db,
        target_type=payload.target_type,
        target_id=payload.target_id,
        is_staff=is_staff,
    )

    existing_open_id = await db.scalar(
        select(Report.id).where(
            Report.reporter_id == current_user.id,
            Report.target_type == payload.target_type,
            Report.target_id == payload.target_id,
            Report.status == ReportStatus.OPEN,
        )
    )
    if existing_open_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an open report for this item.",
        )

    report = Report(
        target_type=payload.target_type,
        target_id=payload.target_id,
        reporter_id=current_user.id,
        reason=payload.reason,
        status=ReportStatus.OPEN,
        resolved_by=None,
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return ReportOut.model_validate(report)
