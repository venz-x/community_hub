from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import (
    DEFAULT_CITY,
    DEFAULT_CURRENCY,
    DEFAULT_CURRENCY_SYMBOL,
    WORK_CATEGORIES,
    UserRole,
)
from app.core.deps import get_optional_user, require_admin
from app.core.query_utils import escape_like
from app.db.session import get_db
from app.models.area import Area
from app.models.user import User
from app.schemas.area import AreaCreate, AreaOut, AreaUpdate, CategoriesOut

categories_router = APIRouter(prefix="/api/categories", tags=["categories"])
areas_router = APIRouter(prefix="/api/areas", tags=["areas"])

_DUPLICATE_AREA_DETAIL = "An area with this slug already exists in this city."


@categories_router.get("", response_model=CategoriesOut)
async def list_categories() -> CategoriesOut:
    return CategoriesOut(
        city=DEFAULT_CITY,
        currency=DEFAULT_CURRENCY,
        currency_symbol=DEFAULT_CURRENCY_SYMBOL,
        categories=list(WORK_CATEGORIES),
    )


@areas_router.get("", response_model=list[AreaOut])
async def list_areas(
    q: str | None = Query(default=None),
    city: str | None = Query(default=None),
    include_inactive: bool = Query(default=False),
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[AreaOut]:
    if include_inactive and (viewer is None or viewer.role != UserRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required to include inactive areas.",
        )

    city_filter = (city if city is not None else DEFAULT_CITY).strip()
    conditions = []
    if city_filter:
        conditions.append(func.lower(Area.city) == city_filter.lower())
    if not include_inactive:
        conditions.append(Area.is_active.is_(True))
    if q is not None and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        conditions.append(
            or_(
                Area.name.ilike(pattern, escape="\\"),
                Area.slug.ilike(pattern, escape="\\"),
            )
        )

    result = await db.scalars(
        select(Area).where(*conditions).order_by(Area.name.asc())
    )
    return [AreaOut.model_validate(area) for area in result.all()]


@areas_router.post("", response_model=AreaOut, status_code=status.HTTP_201_CREATED)
async def create_area(
    payload: AreaCreate,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AreaOut:
    assert payload.slug is not None
    existing = await db.scalar(
        select(Area.id).where(Area.city == payload.city, Area.slug == payload.slug)
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=_DUPLICATE_AREA_DETAIL,
        )

    area = Area(
        name=payload.name,
        city=payload.city,
        slug=payload.slug,
        is_active=payload.is_active,
    )
    try:
        async with db.begin_nested():
            db.add(area)
            await db.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=_DUPLICATE_AREA_DETAIL,
        )

    await db.commit()
    await db.refresh(area)
    return AreaOut.model_validate(area)


@areas_router.patch("/{area_id}", response_model=AreaOut)
async def update_area(
    area_id: int,
    payload: AreaUpdate,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AreaOut:
    area = await db.scalar(
        select(Area).where(Area.id == area_id).execution_options(populate_existing=True)
    )
    if area is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Area not found.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return AreaOut.model_validate(area)

    next_city = updates.get("city", area.city)
    next_slug = updates.get("slug", area.slug)
    if next_city != area.city or next_slug != area.slug:
        conflict = await db.scalar(
            select(Area.id).where(
                Area.city == next_city,
                Area.slug == next_slug,
                Area.id != area.id,
            )
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=_DUPLICATE_AREA_DETAIL,
            )

    for field_name, field_value in updates.items():
        setattr(area, field_name, field_value)

    try:
        async with db.begin_nested():
            await db.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=_DUPLICATE_AREA_DETAIL,
        )

    await db.commit()
    await db.refresh(area)
    return AreaOut.model_validate(area)
