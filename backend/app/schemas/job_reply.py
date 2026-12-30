from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.phone import normalize_bd_phone
from app.schemas.common import ContactLinks


def _clean_note(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 1000:
        raise ValueError("Note must be at most 1000 characters.")
    return cleaned


class JobReplyOut(BaseModel):
    id: UUID
    job_post_id: UUID
    worker_id: UUID
    worker_name: str
    display_name: str
    phone: str | None
    contact_links: ContactLinks | None
    note: str | None
    agrees_to_pay: bool
    counter_amount: int | None
    is_mine: bool
    can_manage: bool
    created_at: datetime
    updated_at: datetime


class JobReplyListResponse(BaseModel):
    items: list[JobReplyOut]
    total: int
    page: int
    page_size: int
    pages: int


class JobReplyCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    display_name: str
    phone: str
    note: str | None = None
    agrees_to_pay: bool = True
    counter_amount: int | None = Field(default=None, gt=0, le=1_000_000)

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Display name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return normalize_bd_phone(v)

    @field_validator("note")
    @classmethod
    def validate_note(cls, v: str | None) -> str | None:
        return _clean_note(v)


class JobReplyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = None
    phone: str | None = None
    note: str | None = None
    agrees_to_pay: bool | None = None
    counter_amount: int | None = Field(default=None, gt=0, le=1_000_000)

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Display name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_bd_phone(v)

    @field_validator("note")
    @classmethod
    def validate_note(cls, v: str | None) -> str | None:
        return _clean_note(v)

    @model_validator(mode="after")
    def reject_null_on_required_fields(self) -> "JobReplyUpdate":
        for field_name in ("display_name", "phone", "agrees_to_pay"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self
