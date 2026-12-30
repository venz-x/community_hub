from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator

from app.core.constants import ReportStatus, ReportTargetType


class ReportCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    target_type: ReportTargetType
    target_id: UUID
    reason: str

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 5 or len(cleaned) > 1000:
            raise ValueError("Reason must be between 5 and 1000 characters.")
        return cleaned


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    target_type: ReportTargetType
    target_id: UUID
    reason: str
    status: ReportStatus
    created_at: datetime
