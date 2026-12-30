from datetime import date, datetime
import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.constants import JobPostStatus, PayUnit
from app.db.base import Base, default_job_expires_at, str_enum, utcnow


class JobPost(Base):
    __tablename__ = "job_posts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    area_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("areas.id", ondelete="RESTRICT"),
        nullable=False,
    )
    landmark: Mapped[str | None] = mapped_column(Text, nullable=True)
    pay_amount: Mapped[int] = mapped_column(Integer, nullable=False)
    pay_unit: Mapped[PayUnit] = mapped_column(
        str_enum(PayUnit, name="pay_unit", length=16),
        nullable=False,
    )
    is_negotiable: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("false"),
        nullable=False,
    )
    workers_needed: Mapped[int] = mapped_column(
        Integer,
        default=1,
        server_default=text("1"),
        nullable=False,
    )
    work_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    contact_phone: Mapped[str] = mapped_column(String(20), nullable=False)
    show_phone_publicly: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("false"),
        nullable=False,
    )
    status: Mapped[JobPostStatus] = mapped_column(
        str_enum(JobPostStatus, name="job_post_status", length=16),
        default=JobPostStatus.OPEN,
        server_default=JobPostStatus.OPEN.value,
        nullable=False,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=default_job_expires_at,
        server_default=text("now() + interval '7 days'"),
        nullable=False,
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
        nullable=False,
    )

    __table_args__ = (
        CheckConstraint("pay_amount > 0", name="pay_amount_positive"),
        CheckConstraint("workers_needed >= 1", name="workers_needed_min"),
        Index(
            "ix_job_posts_area_status_category_created_at",
            "area_id",
            "status",
            "category",
            created_at.desc(),
        ),
    )
