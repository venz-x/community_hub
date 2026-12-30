from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import UserRole, WorkerHubStatus
from app.core.deps import get_optional_user, require_mod_or_admin
from app.core.phone import build_contact_links
from app.core.query_utils import escape_like, total_pages, utcnow
from app.db.session import get_db
from app.models.area import Area
from app.models.user import User
from app.models.worker_hub import WorkerHub
from app.schemas.area import AreaBrief
from app.schemas.worker_hub import (
    WorkerHubCreate,
    WorkerHubListResponse,
    WorkerHubOut,
    WorkerHubUpdate,
)

router = APIRouter(prefix="/api/hubs", tags=["worker-hubs"])


def _is_staff(viewer: User | None) -> bool:
    return viewer is not None and viewer.role in (UserRole.MOD, UserRole.ADMIN)


def _serialize_hub(hub: WorkerHub, area: Area) -> WorkerHubOut:
    return WorkerHubOut(
        id=hub.id,
        name=hub.name,
        area=AreaBrief.model_validate(area),
        landmark=hub.landmark,
        skills=list(hub.skills),
        approx_workers=hub.approx_workers,
        usual_hours=hub.usual_hours,
        coordinator_name=hub.coordinator_name,
        coordinator_phone=hub.coordinator_phone,
        contact_links=build_contact_links(hub.coordinator_phone),
        notes=hub.notes,
        status=hub.status,
        created_at=hub.created_at,
        updated_at=hub.updated_at,
    )


async def _get_active_area_or_400(db: AsyncSession, area_id: int) -> Area:
    area = await db.scalar(select(Area).where(Area.id == area_id))
    if area is None or not area.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected area does not exist or is inactive.",
        )
    return area


@router.get("", response_model=WorkerHubListResponse)
async def list_worker_hubs(
    area_id: int | None = Query(default=None, gt=0),
    skill: str | None = Query(default=None),
    q: str | None = Query(default=None),
    hub_status: Literal["active", "inactive", "all"] = Query(
        default="active",
        alias="status",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> WorkerHubListResponse:
    if hub_status != "active" and not _is_staff(viewer):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Moderator or admin access required for this status filter.",
        )

    conditions = []
    if hub_status == "active":
        conditions.append(WorkerHub.status == WorkerHubStatus.ACTIVE)
    elif hub_status == "inactive":
        conditions.append(WorkerHub.status == WorkerHubStatus.INACTIVE)

    if area_id is not None:
        conditions.append(WorkerHub.area_id == area_id)

    if skill is not None and skill.strip():
        skill_col = func.unnest(WorkerHub.skills).column_valued("skill_elem")
        conditions.append(
            exists(
                select(1).where(func.lower(skill_col) == skill.strip().lower())
            )
        )

    if q is not None and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        conditions.append(
            or_(
                WorkerHub.name.ilike(pattern, escape="\\"),
                WorkerHub.landmark.ilike(pattern, escape="\\"),
                WorkerHub.notes.ilike(pattern, escape="\\"),
                WorkerHub.coordinator_name.ilike(pattern, escape="\\"),
                Area.name.ilike(pattern, escape="\\"),
            )
        )

    total = (
        await db.scalar(
            select(func.count(WorkerHub.id))
            .select_from(WorkerHub)
            .join(Area, WorkerHub.area_id == Area.id)
            .where(*conditions)
        )
        or 0
    )

    offset = (page - 1) * page_size
    rows = (
        await db.execute(
            select(WorkerHub, Area)
            .join(Area, WorkerHub.area_id == Area.id)
            .where(*conditions)
            .order_by(
                WorkerHub.updated_at.desc(),
                WorkerHub.created_at.desc(),
                WorkerHub.id.desc(),
            )
            .offset(offset)
            .limit(page_size)
        )
    ).all()

    return WorkerHubListResponse(
        items=[_serialize_hub(hub, area) for hub, area in rows],
        total=total,
        page=page,
        page_size=page_size,
        pages=total_pages(total, page_size),
    )


@router.get("/{hub_id}", response_model=WorkerHubOut)
async def get_worker_hub(
    hub_id: UUID,
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> WorkerHubOut:
    row = (
        await db.execute(
            select(WorkerHub, Area)
            .join(Area, WorkerHub.area_id == Area.id)
            .where(WorkerHub.id == hub_id)
        )
    ).first()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Worker Hub not found.",
        )

    hub, area = row
    if hub.status == WorkerHubStatus.INACTIVE and not _is_staff(viewer):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Worker Hub not found.",
        )

    return _serialize_hub(hub, area)


@router.post("", response_model=WorkerHubOut, status_code=status.HTTP_201_CREATED)
async def create_worker_hub(
    payload: WorkerHubCreate,
    current_user: User = Depends(require_mod_or_admin),
    db: AsyncSession = Depends(get_db),
) -> WorkerHubOut:
    area = await _get_active_area_or_400(db, payload.area_id)

    hub = WorkerHub(
        name=payload.name,
        area_id=area.id,
        landmark=payload.landmark,
        skills=list(payload.skills),
        approx_workers=payload.approx_workers,
        usual_hours=payload.usual_hours,
        coordinator_name=payload.coordinator_name,
        coordinator_phone=payload.coordinator_phone,
        notes=payload.notes,
        status=payload.status,
        created_by=current_user.id,
    )
    db.add(hub)
    await db.commit()
    await db.refresh(hub)
    return _serialize_hub(hub, area)


@router.patch("/{hub_id}", response_model=WorkerHubOut)
async def update_worker_hub(
    hub_id: UUID,
    payload: WorkerHubUpdate,
    _staff: User = Depends(require_mod_or_admin),
    db: AsyncSession = Depends(get_db),
) -> WorkerHubOut:
    row = (
        await db.execute(
            select(WorkerHub, Area)
            .join(Area, WorkerHub.area_id == Area.id)
            .where(WorkerHub.id == hub_id)
            .execution_options(populate_existing=True)
        )
    ).first()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Worker Hub not found.",
        )

    hub, area = row
    updates = payload.model_dump(exclude_unset=True)

    if "area_id" in updates:
        area = await _get_active_area_or_400(db, updates["area_id"])

    for field_name, field_value in updates.items():
        setattr(hub, field_name, field_value)

    hub.updated_at = utcnow()
    await db.commit()
    await db.refresh(hub)
    return _serialize_hub(hub, area)
