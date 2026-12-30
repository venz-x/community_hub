from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.constants import WORK_CATEGORIES, WorkerHubStatus
from app.core.phone import normalize_bd_phone
from app.schemas.area import AreaBrief
from app.schemas.common import ContactLinks

_WORK_CATEGORY_BY_LOWER: dict[str, str] = {
    cat.lower(): cat for cat in WORK_CATEGORIES
}


def _clean_optional_text(value: str | None, *, field_name: str, max_length: int) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > max_length:
        raise ValueError(f"{field_name} must be at most {max_length} characters.")
    return cleaned


def _validate_skills(values: list[str]) -> list[str]:
    if len(values) > 15:
        raise ValueError("At most 15 skills are allowed.")
    deduped: list[str] = []
    seen: set[str] = set()
    for raw in values:
        cleaned = raw.strip()
        if not cleaned or len(cleaned) > 60:
            raise ValueError("Each skill must be between 1 and 60 characters.")
        canonical = _WORK_CATEGORY_BY_LOWER.get(cleaned.lower())
        if canonical is None:
            raise ValueError(
                f"Unknown skill '{cleaned}'. Must match one of the supported work categories."
            )
        key = canonical.lower()
        if key not in seen:
            seen.add(key)
            deduped.append(canonical)
    return deduped


class WorkerHubOut(BaseModel):
    id: UUID
    name: str
    area: AreaBrief
    landmark: str | None
    skills: list[str]
    approx_workers: int | None
    usual_hours: str | None
    coordinator_name: str
    coordinator_phone: str
    contact_links: ContactLinks
    notes: str | None
    status: WorkerHubStatus
    created_at: datetime
    updated_at: datetime


class WorkerHubListResponse(BaseModel):
    items: list[WorkerHubOut]
    total: int
    page: int
    page_size: int
    pages: int


class WorkerHubCreate(BaseModel):
    name: str
    area_id: int = Field(gt=0)
    landmark: str | None = None
    skills: list[str] = Field(default_factory=list)
    approx_workers: int | None = Field(default=None, gt=0, le=5000)
    usual_hours: str | None = None
    coordinator_name: str
    coordinator_phone: str
    notes: str | None = None
    status: WorkerHubStatus = WorkerHubStatus.ACTIVE

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3 or len(cleaned) > 180:
            raise ValueError("Hub name must be between 3 and 180 characters.")
        return cleaned

    @field_validator("landmark")
    @classmethod
    def validate_landmark(cls, v: str | None) -> str | None:
        return _clean_optional_text(v, field_name="Landmark", max_length=500)

    @field_validator("skills")
    @classmethod
    def validate_skills(cls, v: list[str]) -> list[str]:
        return _validate_skills(v)

    @field_validator("usual_hours")
    @classmethod
    def validate_usual_hours(cls, v: str | None) -> str | None:
        return _clean_optional_text(v, field_name="Usual hours", max_length=120)

    @field_validator("coordinator_name")
    @classmethod
    def validate_coordinator_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Coordinator name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("coordinator_phone")
    @classmethod
    def validate_coordinator_phone(cls, v: str) -> str:
        return normalize_bd_phone(v)

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, v: str | None) -> str | None:
        return _clean_optional_text(v, field_name="Notes", max_length=2000)


class WorkerHubUpdate(BaseModel):
    name: str | None = None
    area_id: int | None = Field(default=None, gt=0)
    landmark: str | None = None
    skills: list[str] | None = None
    approx_workers: int | None = Field(default=None, gt=0, le=5000)
    usual_hours: str | None = None
    coordinator_name: str | None = None
    coordinator_phone: str | None = None
    notes: str | None = None
    status: WorkerHubStatus | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 3 or len(cleaned) > 180:
            raise ValueError("Hub name must be between 3 and 180 characters.")
        return cleaned

    @field_validator("landmark")
    @classmethod
    def validate_landmark(cls, v: str | None) -> str | None:
        return _clean_optional_text(v, field_name="Landmark", max_length=500)

    @field_validator("skills")
    @classmethod
    def validate_skills(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        return _validate_skills(v)

    @field_validator("usual_hours")
    @classmethod
    def validate_usual_hours(cls, v: str | None) -> str | None:
        return _clean_optional_text(v, field_name="Usual hours", max_length=120)

    @field_validator("coordinator_name")
    @classmethod
    def validate_coordinator_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Coordinator name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("coordinator_phone")
    @classmethod
    def validate_coordinator_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_bd_phone(v)

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, v: str | None) -> str | None:
        return _clean_optional_text(v, field_name="Notes", max_length=2000)

    @model_validator(mode="after")
    def reject_null_on_required_fields(self) -> "WorkerHubUpdate":
        non_nullable = (
            "name",
            "area_id",
            "skills",
            "coordinator_name",
            "coordinator_phone",
            "status",
        )
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self
