from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.core.constants import ReportStatus, ReportTargetType, UserRole


class ReportTargetSummary(BaseModel):
    label: str
    status: str
    parent_job_id: str | None = None


class AdminReportOut(BaseModel):
    id: UUID
    target_type: ReportTargetType
    target_id: UUID
    target_summary: ReportTargetSummary | None
    reporter_id: UUID
    reporter_name: str
    reporter_email: str
    reason: str
    status: ReportStatus
    resolved_by: UUID | None
    resolved_by_name: str | None
    created_at: datetime
    updated_at: datetime


class AdminReportListResponse(BaseModel):
    items: list[AdminReportOut]
    total: int
    page: int
    page_size: int
    pages: int


class ReportResolveUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["resolved", "dismissed"]
    remove_target: bool = False


class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    name: str
    avatar_url: str | None
    default_phone: str | None
    role: UserRole
    is_banned: bool
    created_at: datetime
    updated_at: datetime


class AdminUserListResponse(BaseModel):
    items: list[AdminUserOut]
    total: int
    page: int
    page_size: int
    pages: int


class UserRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: UserRole


class UserBanUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_banned: bool
