from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes.jobs import (
    effective_job_status,
    job_status_filter,
    reply_counts_subquery,
    serialize_job,
)
from app.core.deps import get_current_user
from app.core.phone import build_contact_links, format_bdt
from app.core.query_utils import total_pages, utcnow
from app.db.session import get_db
from app.models.area import Area
from app.models.job_post import JobPost
from app.models.job_reply import JobReply
from app.models.user import User
from app.schemas.area import AreaBrief
from app.schemas.job_post import JobPostListResponse
from app.schemas.me import MyReplyListResponse, MyReplyOut

router = APIRouter(prefix="/api/me", tags=["me"])


@router.get("/posts", response_model=JobPostListResponse)
async def list_my_posts(
    post_status: Literal["all", "open", "filled", "expired", "removed"] = Query(
        default="all",
        alias="status",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobPostListResponse:
    now = utcnow()
    conditions = [JobPost.author_id == current_user.id]
    if post_status != "all":
        conditions.append(job_status_filter(post_status, now))

    total = (
        await db.scalar(select(func.count(JobPost.id)).where(*conditions))
        or 0
    )

    reply_counts = reply_counts_subquery()
    offset = (page - 1) * page_size
    rows = (
        await db.execute(
            select(
                JobPost,
                Area,
                func.coalesce(reply_counts.c.reply_count, 0).label("reply_count"),
            )
            .join(Area, JobPost.area_id == Area.id)
            .outerjoin(reply_counts, reply_counts.c.job_post_id == JobPost.id)
            .where(*conditions)
            .order_by(JobPost.created_at.desc(), JobPost.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    ).all()

    return JobPostListResponse(
        items=[
            serialize_job(job, area, current_user.name, reply_count, current_user, now)
            for job, area, reply_count in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        pages=total_pages(total, page_size),
    )


@router.get("/replies", response_model=MyReplyListResponse)
async def list_my_replies(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MyReplyListResponse:
    now = utcnow()

    total = (
        await db.scalar(
            select(func.count(JobReply.id)).where(JobReply.worker_id == current_user.id)
        )
        or 0
    )

    offset = (page - 1) * page_size
    rows = (
        await db.execute(
            select(JobReply, JobPost, Area)
            .join(JobPost, JobReply.job_post_id == JobPost.id)
            .join(Area, JobPost.area_id == Area.id)
            .where(JobReply.worker_id == current_user.id)
            .order_by(JobReply.created_at.desc(), JobReply.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    ).all()

    items = [
        MyReplyOut(
            id=reply.id,
            display_name=reply.display_name,
            phone=reply.phone,
            contact_links=build_contact_links(reply.phone),
            note=reply.note,
            agrees_to_pay=reply.agrees_to_pay,
            counter_amount=reply.counter_amount,
            created_at=reply.created_at,
            updated_at=reply.updated_at,
            job_id=job.id,
            job_title=job.title,
            job_category=job.category,
            job_area=AreaBrief.model_validate(area),
            job_pay_amount=job.pay_amount,
            job_pay_unit=job.pay_unit,
            job_pay_display=format_bdt(job.pay_amount, job.pay_unit),
            job_is_negotiable=job.is_negotiable,
            job_status=effective_job_status(job, now),
        )
        for reply, job, area in rows
    ]

    return MyReplyListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=total_pages(total, page_size),
    )
