import re

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

from app.core.constants import DEFAULT_CITY
from app.core.query_utils import slugify_area

_AREA_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$", re.ASCII)


def _validate_slug(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) < 2 or len(cleaned) > 120 or not _AREA_SLUG_RE.fullmatch(cleaned):
        raise ValueError(
            "Slug must be 2-120 lowercase ASCII letters, digits, or hyphens."
        )
    return cleaned


class AreaBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    city: str
    name: str
    slug: str


class AreaOut(AreaBrief):
    is_active: bool


class CategoriesOut(BaseModel):
    city: str
    currency: str
    currency_symbol: str
    categories: list[str]


class AreaCreate(BaseModel):
    name: str
    city: str = DEFAULT_CITY
    slug: str | None = None
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Area name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 80:
            raise ValueError("City must be between 2 and 80 characters.")
        return cleaned

    @field_validator("slug")
    @classmethod
    def validate_optional_slug(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_slug(v)

    @model_validator(mode="after")
    def derive_slug_if_missing(self) -> "AreaCreate":
        if self.slug is None:
            derived = slugify_area(self.name)
            if not derived or len(derived) < 2 or len(derived) > 120:
                raise ValueError(
                    "Could not derive a valid slug from area name; provide an explicit slug."
                )
            self.slug = derived
        return self


class AreaUpdate(BaseModel):
    name: str | None = None
    city: str | None = None
    slug: str | None = None
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 120:
            raise ValueError("Area name must be between 2 and 120 characters.")
        return cleaned

    @field_validator("city")
    @classmethod
    def validate_city(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2 or len(cleaned) > 80:
            raise ValueError("City must be between 2 and 80 characters.")
        return cleaned

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _validate_slug(v)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> "AreaUpdate":
        for field_name in ("name", "city", "slug", "is_active"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self
