from datetime import datetime
import uuid

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.constants import WorkerHubStatus
from app.db.base import Base, str_enum, utcnow


class WorkerHub(Base):
    __tablename__ = "worker_hubs"
    __table_args__ = (
        CheckConstraint(
            "approx_workers IS NULL OR approx_workers > 0",
            name="approx_workers_positive",
        ),
        Index("ix_worker_hubs_area_id_status", "area_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    area_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("areas.id", ondelete="RESTRICT"),
        nullable=False,
    )
    landmark: Mapped[str | None] = mapped_column(Text, nullable=True)
    skills: Mapped[list[str]] = mapped_column(
        ARRAY(String(60)),
        default=list,
        server_default=text("'{}'::varchar[]"),
        nullable=False,
    )
    approx_workers: Mapped[int | None] = mapped_column(Integer, nullable=True)
    usual_hours: Mapped[str | None] = mapped_column(String(120), nullable=True)
    coordinator_name: Mapped[str] = mapped_column(String(120), nullable=False)
    coordinator_phone: Mapped[str] = mapped_column(String(20), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[WorkerHubStatus] = mapped_column(
        str_enum(WorkerHubStatus, name="worker_hub_status", length=16),
        default=WorkerHubStatus.ACTIVE,
        server_default=WorkerHubStatus.ACTIVE.value,
        nullable=False,
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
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
