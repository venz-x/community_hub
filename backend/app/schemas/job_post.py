from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.constants import JobPostStatus, PayUnit, WORK_CATEGORIES
from app.core.phone import normalize_bd_phone
from app.core.query_utils import today_dhaka
from app.schemas.area import AreaBrief
from app.schemas.common import ContactLinks

_VALID_CATEGORIES = frozenset(WORK_CATEGORIES)


def _clean_landmark(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 500:
        raise ValueError("Landmark must be at most 500 characters.")
    return cleaned


def _validate_category(value: str) -> str:
    cleaned = value.strip()
    if cleaned not in _VALID_CATEGORIES:
        raise ValueError("Invalid work category.")
    return cleaned


def _validate_future_or_today_work_date(value: date | None) -> date | None:
    if value is None:
        return None
    if value < today_dhaka():
        raise ValueError("Work date cannot be in the past.")
    return value


class JobPostOut(BaseModel):
    id: UUID
    title: str
    description: str
    category: str
    area: AreaBrief
    landmark: str | None
    pay_amount: int
    pay_unit: PayUnit
    pay_display: str
    is_negotiable: bool
    workers_needed: int
    work_date: date | None
    show_phone_publicly: bool
    contact_phone: str | None
    contact_links: ContactLinks | None
    status: JobPostStatus
    expires_at: datetime
    reply_count: int
    author_id: UUID
    author_name: str
    can_manage: bool
    created_at: datetime
    updated_at: datetime


class JobPostListResponse(BaseModel):
    items: list[JobPostOut]
    total: int
    page: int
    page_size: int
    pages: int


class JobPostCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str
    description: str
    category: str
    area_id: int = Field(gt=0)
    landmark: str | None = None
    pay_amount: int = Field(gt=0, le=1_000_000)
    pay_unit: PayUnit
    is_negotiable: bool = False
    workers_needed: int = Field(default=1, ge=1, le=500)
    work_date: date | None = None
    contact_phone: str
    show_phone_publicly: bool = False

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3 or len(cleaned) > 160:
            raise ValueError("Title must be between 3 and 160 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 10 or len(cleaned) > 3000:
            raise ValueError("Description must be between 10 and 3000 characters.")
        return cleaned

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        return _validate_category(v)

    @field_validator("landmark")
    @classmethod
    def validate_landmark(cls, v: str | None) -> str | None:
        return _clean_landmark(v)

    @field_validator("work_date")
    @classmethod
    def validate_work_date(cls, v: date | None) -> date | None:
        return _validate_future_or_today_work_date(v)

    @field_validator("contact_phone")
    @classmethod
    def validate_contact_phone(cls, v: str) -> str:
        return normalize_bd_phone(v)


class JobPostUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    description: str | None = None
    category: str | None = None
    area_id: int | None = Field(default=None, gt=0)
    landmark: str | None = None
    pay_amount: int | None = Field(default=None, gt=0, le=1_000_000)
    pay_unit: PayUnit | None = None
    is_negotiable: bool | None = None
    workers_needed: int | None = Field(default=None, ge=1, le=500)
    work_date: date | None = None
    contact_phone: str | None = None
    show_phone_publicly: bool | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 3 or len(cleaned) > 160:
            raise ValueError("Title must be between 3 and 160 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 10 or len(cleaned) > 3000:
            raise ValueError("Description must be between 10 and 3000 characters.")
        return cleaned

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_category(v)

    @field_validator("landmark")
    @classmethod
    def validate_landmark(cls, v: str | None) -> str | None:
        return _clean_landmark(v)

    @field_validator("work_date")
    @classmethod
    def validate_work_date(cls, v: date | None) -> date | None:
        return _validate_future_or_today_work_date(v)

    @field_validator("contact_phone")
    @classmethod
    def validate_contact_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_bd_phone(v)

    @model_validator(mode="after")
    def reject_null_on_required_fields(self) -> "JobPostUpdate":
        non_nullable = (
            "title",
            "description",
            "category",
            "area_id",
            "pay_amount",
            "pay_unit",
            "is_negotiable",
            "workers_needed",
            "contact_phone",
            "show_phone_publicly",
        )
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self
