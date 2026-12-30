from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import (
    DEFAULT_JOB_EXPIRY_DAYS,
    WORK_CATEGORIES,
    JobPostStatus,
    PayUnit,
    UserRole,
)
from app.core.deps import get_current_user, get_optional_user
from app.core.phone import build_contact_links, format_bdt
from app.core.query_utils import escape_like, total_pages, utcnow
from app.db.session import get_db
from app.models.area import Area
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from app.models.user import User
from app.schemas.area import AreaBrief
from app.schemas.common import ActionStatusResponse
from app.schemas.job_post import (
    JobPostCreate,
    JobPostListResponse,
    JobPostOut,
    JobPostUpdate,
)

router = APIRouter(prefix="/api/jobs", tags=["jobs"])

_VALID_CATEGORIES = frozenset(WORK_CATEGORIES)


def _is_staff(viewer: User | None) -> bool:
    return viewer is not None and viewer.role in (UserRole.MOD, UserRole.ADMIN)


def effective_job_status(job: JobPost, now: datetime) -> JobPostStatus:
    if job.status == JobPostStatus.OPEN and job.expires_at <= now:
        return JobPostStatus.EXPIRED
    return job.status


def can_manage_job(job: JobPost, viewer: User | None) -> bool:
    if viewer is None:
        return False
    return viewer.id == job.author_id or _is_staff(viewer)


def can_view_job_contact(
    job: JobPost,
    eff_status: JobPostStatus,
    viewer: User | None,
) -> bool:
    if can_manage_job(job, viewer):
        return True
    return bool(job.show_phone_publicly and eff_status == JobPostStatus.OPEN)


def _reply_counts_subquery():
    return (
        select(
            JobReply.job_post_id.label("job_post_id"),
            func.count(JobReply.id).label("reply_count"),
        )
        .group_by(JobReply.job_post_id)
        .subquery()
    )


def _serialize_job(
    job: JobPost,
    area: Area,
    author_name: str,
    reply_count: int,
    viewer: User | None,
    now: datetime,
) -> JobPostOut:
    eff_status = effective_job_status(job, now)
    manageable = can_manage_job(job, viewer)
    show_contact = can_view_job_contact(job, eff_status, viewer)

    return JobPostOut(
        id=job.id,
        title=job.title,
        description=job.description,
        category=job.category,
        area=AreaBrief.model_validate(area),
        landmark=job.landmark,
        pay_amount=job.pay_amount,
        pay_unit=job.pay_unit,
        pay_display=format_bdt(job.pay_amount, job.pay_unit),
        is_negotiable=job.is_negotiable,
        workers_needed=job.workers_needed,
        work_date=job.work_date,
        show_phone_publicly=job.show_phone_publicly,
        contact_phone=job.contact_phone if show_contact else None,
        contact_links=build_contact_links(job.contact_phone) if show_contact else None,
        status=eff_status,
        expires_at=job.expires_at,
        reply_count=int(reply_count),
        author_id=job.author_id,
        author_name=author_name,
        can_manage=manageable,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


async def _get_active_area_or_400(db: AsyncSession, area_id: int) -> Area:
    area = await db.scalar(select(Area).where(Area.id == area_id))
    if area is None or not area.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected area does not exist or is inactive.",
        )
    return area


async def _fetch_job_row(db: AsyncSession, job_id: UUID):
    reply_counts = _reply_counts_subquery()
    return (
        await db.execute(
            select(
                JobPost,
                Area,
                User.name.label("author_name"),
                func.coalesce(reply_counts.c.reply_count, 0).label("reply_count"),
            )
            .join(Area, JobPost.area_id == Area.id)
            .join(User, JobPost.author_id == User.id)
            .outerjoin(reply_counts, reply_counts.c.job_post_id == JobPost.id)
            .where(JobPost.id == job_id)
            .execution_options(populate_existing=True)
        )
    ).first()


@router.get("", response_model=JobPostListResponse)
async def list_jobs(
    area_id: int | None = Query(default=None, gt=0),
    category: str | None = Query(default=None),
    pay_unit: PayUnit | None = Query(default=None),
    q: str | None = Query(default=None),
    job_status: Literal["open", "filled", "expired", "removed"] = Query(
        default="open",
        alias="status",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> JobPostListResponse:
    now = utcnow()

    if job_status == "removed" and not _is_staff(viewer):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Moderator or admin access required to list removed job posts.",
        )

    conditions = []
    if job_status == "open":
        conditions.append(
            and_(JobPost.status == JobPostStatus.OPEN, JobPost.expires_at > now)
        )
    elif job_status == "filled":
        conditions.append(JobPost.status == JobPostStatus.FILLED)
    elif job_status == "expired":
        conditions.append(
            or_(
                JobPost.status == JobPostStatus.EXPIRED,
                and_(JobPost.status == JobPostStatus.OPEN, JobPost.expires_at <= now),
            )
        )
    elif job_status == "removed":
        conditions.append(JobPost.status == JobPostStatus.REMOVED)

    if area_id is not None:
        conditions.append(JobPost.area_id == area_id)

    if category is not None:
        cleaned_category = category.strip()
        if cleaned_category not in _VALID_CATEGORIES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid work category filter.",
            )
        conditions.append(JobPost.category == cleaned_category)

    if pay_unit is not None:
        conditions.append(JobPost.pay_unit == pay_unit)

    if q is not None and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        conditions.append(
            or_(
                JobPost.title.ilike(pattern, escape="\\"),
                JobPost.description.ilike(pattern, escape="\\"),
                JobPost.landmark.ilike(pattern, escape="\\"),
                Area.name.ilike(pattern, escape="\\"),
            )
        )

    total = (
        await db.scalar(
            select(func.count(JobPost.id))
            .select_from(JobPost)
            .join(Area, JobPost.area_id == Area.id)
            .where(*conditions)
        )
        or 0
    )

    reply_counts = _reply_counts_subquery()
    offset = (page - 1) * page_size
    rows = (
        await db.execute(
            select(
                JobPost,
                Area,
                User.name.label("author_name"),
                func.coalesce(reply_counts.c.reply_count, 0).label("reply_count"),
            )
            .join(Area, JobPost.area_id == Area.id)
            .join(User, JobPost.author_id == User.id)
            .outerjoin(reply_counts, reply_counts.c.job_post_id == JobPost.id)
            .where(*conditions)
            .order_by(JobPost.created_at.desc(), JobPost.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    ).all()

    return JobPostListResponse(
        items=[
            _serialize_job(job, area, author_name, reply_count, viewer, now)
            for job, area, author_name, reply_count in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        pages=total_pages(total, page_size),
    )


@router.get("/{job_id}", response_model=JobPostOut)
async def get_job(
    job_id: UUID,
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> JobPostOut:
    now = utcnow()
    row = await _fetch_job_row(db, job_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    job, area, author_name, reply_count = row
    if job.status == JobPostStatus.REMOVED and not can_manage_job(job, viewer):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    return _serialize_job(job, area, author_name, reply_count, viewer, now)


@router.post("", response_model=JobPostOut, status_code=status.HTTP_201_CREATED)
async def create_job(
    payload: JobPostCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobPostOut:
    area = await _get_active_area_or_400(db, payload.area_id)
    now = utcnow()

    job = JobPost(
        title=payload.title,
        description=payload.description,
        category=payload.category,
        area_id=area.id,
        landmark=payload.landmark,
        pay_amount=payload.pay_amount,
        pay_unit=payload.pay_unit,
        is_negotiable=payload.is_negotiable,
        workers_needed=payload.workers_needed,
        work_date=payload.work_date,
        contact_phone=payload.contact_phone,
        show_phone_publicly=payload.show_phone_publicly,
        status=JobPostStatus.OPEN,
        expires_at=now + timedelta(days=DEFAULT_JOB_EXPIRY_DAYS),
        author_id=current_user.id,
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    return _serialize_job(job, area, current_user.name, 0, current_user, now)


@router.patch("/{job_id}", response_model=JobPostOut)
async def update_job(
    job_id: UUID,
    payload: JobPostUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobPostOut:
    row = await _fetch_job_row(db, job_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    job, area, author_name, reply_count = row
    if not can_manage_job(job, current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to edit this job post.",
        )

    if job.status == JobPostStatus.REMOVED and not _is_staff(current_user):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Removed posts cannot be edited.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if "area_id" in updates:
        area = await _get_active_area_or_400(db, updates["area_id"])

    for field_name, field_value in updates.items():
        setattr(job, field_name, field_value)

    now = utcnow()
    job.updated_at = now
    await db.commit()
    await db.refresh(job)
    return _serialize_job(job, area, author_name, reply_count, current_user, now)


@router.post("/{job_id}/fill", response_model=JobPostOut)
async def fill_job(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobPostOut:
    row = await _fetch_job_row(db, job_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    job, area, author_name, reply_count = row
    if not can_manage_job(job, current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to update this job post.",
        )

    if job.status == JobPostStatus.REMOVED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Removed posts cannot be marked as filled.",
        )

    now = utcnow()
    job.status = JobPostStatus.FILLED
    job.updated_at = now
    await db.commit()
    await db.refresh(job)
    return _serialize_job(job, area, author_name, reply_count, current_user, now)


@router.delete("/{job_id}", response_model=ActionStatusResponse)
async def delete_job(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ActionStatusResponse:
    job = await db.scalar(
        select(JobPost)
        .where(JobPost.id == job_id)
        .execution_options(populate_existing=True)
    )
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    if not can_manage_job(job, current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to remove this job post.",
        )

    job.status = JobPostStatus.REMOVED
    job.updated_at = utcnow()
    await db.commit()
    return ActionStatusResponse(
        ok=True,
        id=job.id,
        status=JobPostStatus.REMOVED.value,
    )
