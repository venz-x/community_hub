from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes.jobs import can_manage_job, effective_job_status
from app.core.constants import JobPostStatus, UserRole
from app.core.deps import get_current_user, get_optional_user
from app.core.phone import build_contact_links
from app.core.query_utils import total_pages, utcnow
from app.db.session import get_db
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from app.models.user import User
from app.schemas.common import ActionStatusResponse
from app.schemas.job_reply import (
    JobReplyCreate,
    JobReplyListResponse,
    JobReplyOut,
    JobReplyUpdate,
)

router = APIRouter(prefix="/api", tags=["replies"])


def _is_staff(viewer: User | None) -> bool:
    return viewer is not None and viewer.role in (UserRole.MOD, UserRole.ADMIN)


def can_view_reply_phone(reply: JobReply, job: JobPost, viewer: User | None) -> bool:
    if viewer is None:
        return False
    return (
        viewer.id == job.author_id
        or viewer.id == reply.worker_id
        or _is_staff(viewer)
    )


def validate_pay_response(
    *,
    job_is_negotiable: bool,
    agrees_to_pay: bool,
    counter_amount: int | None,
) -> None:
    if not job_is_negotiable:
        if not agrees_to_pay:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Non-negotiable jobs require agreeing to the listed pay.",
            )
        if counter_amount is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Counter-offers are only allowed on negotiable jobs.",
            )

    if agrees_to_pay and counter_amount is not None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Remove the counter amount when agreeing to the listed pay.",
        )

    if not agrees_to_pay and counter_amount is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide a counter amount when not agreeing to the listed pay.",
        )


def _serialize_reply(
    reply: JobReply,
    job: JobPost,
    worker_name: str,
    viewer: User | None,
) -> JobReplyOut:
    show_phone = can_view_reply_phone(reply, job, viewer)
    is_mine = viewer is not None and viewer.id == reply.worker_id
    can_manage = is_mine or _is_staff(viewer)

    return JobReplyOut(
        id=reply.id,
        job_post_id=reply.job_post_id,
        worker_id=reply.worker_id,
        worker_name=worker_name,
        display_name=reply.display_name,
        phone=reply.phone if show_phone else None,
        contact_links=build_contact_links(reply.phone) if show_phone else None,
        note=reply.note,
        agrees_to_pay=reply.agrees_to_pay,
        counter_amount=reply.counter_amount,
        is_mine=is_mine,
        can_manage=can_manage,
        created_at=reply.created_at,
        updated_at=reply.updated_at,
    )


@router.get("/jobs/{job_id}/replies", response_model=JobReplyListResponse)
async def list_job_replies(
    job_id: UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> JobReplyListResponse:
    job = await db.scalar(select(JobPost).where(JobPost.id == job_id))
    if job is None or (
        job.status == JobPostStatus.REMOVED and not can_manage_job(job, viewer)
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    total = (
        await db.scalar(
            select(func.count(JobReply.id)).where(JobReply.job_post_id == job.id)
        )
        or 0
    )

    offset = (page - 1) * page_size
    rows = (
        await db.execute(
            select(JobReply, User.name.label("worker_name"))
            .join(User, JobReply.worker_id == User.id)
            .where(JobReply.job_post_id == job.id)
            .order_by(JobReply.created_at.desc(), JobReply.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    ).all()

    return JobReplyListResponse(
        items=[
            _serialize_reply(reply, job, worker_name, viewer)
            for reply, worker_name in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        pages=total_pages(total, page_size),
    )


@router.post(
    "/jobs/{job_id}/replies",
    response_model=JobReplyOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_job_reply(
    job_id: UUID,
    payload: JobReplyCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobReplyOut:
    job = await db.scalar(
        select(JobPost).where(JobPost.id == job_id).execution_options(populate_existing=True)
    )
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    if job.status == JobPostStatus.REMOVED:
        if can_manage_job(job, current_user):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This job is no longer accepting replies.",
            )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job post not found.",
        )

    eff_status = effective_job_status(job, utcnow())
    if eff_status != JobPostStatus.OPEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This job is no longer accepting replies.",
        )

    if job.author_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot reply to your own job post.",
        )

    validate_pay_response(
        job_is_negotiable=job.is_negotiable,
        agrees_to_pay=payload.agrees_to_pay,
        counter_amount=payload.counter_amount,
    )

    existing_reply_id = await db.scalar(
        select(JobReply.id).where(
            JobReply.job_post_id == job.id,
            JobReply.worker_id == current_user.id,
        )
    )
    if existing_reply_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already replied to this job. Edit your existing reply instead.",
        )

    reply = JobReply(
        job_post_id=job.id,
        worker_id=current_user.id,
        display_name=payload.display_name,
        phone=payload.phone,
        note=payload.note,
        agrees_to_pay=payload.agrees_to_pay,
        counter_amount=payload.counter_amount,
    )
    try:
        async with db.begin_nested():
            db.add(reply)
            await db.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already replied to this job. Edit your existing reply instead.",
        )

    await db.commit()
    await db.refresh(reply)
    return _serialize_reply(reply, job, current_user.name, current_user)


@router.patch("/replies/{reply_id}", response_model=JobReplyOut)
async def update_job_reply(
    reply_id: UUID,
    payload: JobReplyUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobReplyOut:
    row = (
        await db.execute(
            select(JobReply, JobPost, User.name.label("worker_name"))
            .join(JobPost, JobReply.job_post_id == JobPost.id)
            .join(User, JobReply.worker_id == User.id)
            .where(JobReply.id == reply_id)
            .execution_options(populate_existing=True)
        )
    ).first()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reply not found.",
        )

    reply, job, worker_name = row
    if reply.worker_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the reply author can edit this reply.",
        )

    if effective_job_status(job, utcnow()) != JobPostStatus.OPEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This job is no longer accepting reply edits.",
        )

    updates = payload.model_dump(exclude_unset=True)
    next_agrees = updates.get("agrees_to_pay", reply.agrees_to_pay)
    next_counter = (
        updates["counter_amount"] if "counter_amount" in updates else reply.counter_amount
    )

    validate_pay_response(
        job_is_negotiable=job.is_negotiable,
        agrees_to_pay=next_agrees,
        counter_amount=next_counter,
    )

    for field_name, field_value in updates.items():
        setattr(reply, field_name, field_value)

    reply.updated_at = utcnow()
    await db.commit()
    await db.refresh(reply)
    return _serialize_reply(reply, job, worker_name, current_user)


@router.delete("/replies/{reply_id}", response_model=ActionStatusResponse)
async def delete_job_reply(
    reply_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ActionStatusResponse:
    reply = await db.scalar(
        select(JobReply)
        .where(JobReply.id == reply_id)
        .execution_options(populate_existing=True)
    )
    if reply is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reply not found.",
        )

    if reply.worker_id != current_user.id and not _is_staff(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to delete this reply.",
        )

    await db.delete(reply)
    await db.commit()
    return ActionStatusResponse(ok=True, id=reply_id, status="deleted")
