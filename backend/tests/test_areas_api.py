from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import (
    DEFAULT_CITY,
    DEFAULT_CURRENCY,
    DEFAULT_CURRENCY_SYMBOL,
    WORK_CATEGORIES,
    UserRole,
)
from app.models.area import Area
from tests.conftest import clear_auth_cookie, make_user, set_auth_cookie


async def test_get_categories_returns_dhaka_metadata_and_all_categories(
    client: AsyncClient,
) -> None:
    resp = await client.get("/api/categories")
    assert resp.status_code == 200
    body = resp.json()
    assert body["city"] == DEFAULT_CITY
    assert body["currency"] == DEFAULT_CURRENCY
    assert body["currency_symbol"] == DEFAULT_CURRENCY_SYMBOL
    assert body["categories"] == WORK_CATEGORIES
    assert len(body["categories"]) == 10


async def test_get_areas_lists_44_sorted_dhaka_areas_and_supports_search(
    client: AsyncClient,
) -> None:
    resp = await client.get("/api/areas")
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) == 44
    names = [item["name"] for item in items]
    assert names == sorted(names)

    search_resp = await client.get("/api/areas", params={"q": "mir"})
    assert search_resp.status_code == 200
    assert [item["slug"] for item in search_resp.json()] == ["mirpur"]

    # Escaped LIKE: literal % should not match all 44 areas
    pct_resp = await client.get("/api/areas", params={"q": "%"})
    assert pct_resp.status_code == 200
    assert pct_resp.json() == []


async def test_get_areas_include_inactive_requires_admin(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    inactive_area = Area(
        city=DEFAULT_CITY,
        name="ZTest Inactive Thana",
        slug="ztest-inactive-thana",
        is_active=False,
    )
    db_session.add(inactive_area)
    await db_session.commit()

    # Guest -> 403
    assert (await client.get("/api/areas", params={"include_inactive": "true"})).status_code == 403

    # Regular user -> 403
    user = await make_user(db_session, role=UserRole.USER)
    set_auth_cookie(client, user)
    assert (await client.get("/api/areas", params={"include_inactive": "true"})).status_code == 403

    # Mod -> 403
    mod = await make_user(db_session, role=UserRole.MOD)
    set_auth_cookie(client, mod)
    assert (await client.get("/api/areas", params={"include_inactive": "true"})).status_code == 403

    # Admin -> 200 including inactive area
    admin = await make_user(db_session, role=UserRole.ADMIN)
    set_auth_cookie(client, admin)
    admin_resp = await client.get("/api/areas", params={"include_inactive": "true"})
    assert admin_resp.status_code == 200
    slugs = [item["slug"] for item in admin_resp.json()]
    assert "ztest-inactive-thana" in slugs
    assert len(slugs) == 45


async def test_post_areas_rbac_auto_slug_and_duplicate_conflict(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    payload = {"name": "Aftab Nagar North"}

    # Guest -> 401
    assert (await client.post("/api/areas", json=payload)).status_code == 401

    # User -> 403
    user = await make_user(db_session, role=UserRole.USER)
    set_auth_cookie(client, user)
    assert (await client.post("/api/areas", json=payload)).status_code == 403

    # Mod -> 403
    mod = await make_user(db_session, role=UserRole.MOD)
    set_auth_cookie(client, mod)
    assert (await client.post("/api/areas", json=payload)).status_code == 403

    # Admin -> 201 with derived slug
    admin = await make_user(db_session, role=UserRole.ADMIN)
    set_auth_cookie(client, admin)
    created = await client.post("/api/areas", json=payload)
    assert created.status_code == 201
    body = created.json()
    assert body["name"] == "Aftab Nagar North"
    assert body["city"] == "Dhaka"
    assert body["slug"] == "aftab-nagar-north"
    assert body["is_active"] is True

    # Duplicate (city, slug) -> 409
    dup = await client.post("/api/areas", json=payload)
    assert dup.status_code == 409

    # Non-derivable slug (symbols only) -> 422
    bad_slug = await client.post("/api/areas", json={"name": "!!!"})
    assert bad_slug.status_code == 422


async def test_patch_areas_rbac_toggle_active_keep_slug_and_conflict(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None

    user = await make_user(db_session, role=UserRole.USER)
    set_auth_cookie(client, user)
    assert (
        await client.patch(f"/api/areas/{mirpur.id}", json={"is_active": False})
    ).status_code == 403

    admin = await make_user(db_session, role=UserRole.ADMIN)
    set_auth_cookie(client, admin)

    # Unknown ID -> 404
    assert (await client.patch("/api/areas/999999", json={"name": "Missing"})).status_code == 404

    # Updating name alone keeps slug unchanged
    renamed = await client.patch(f"/api/areas/{mirpur.id}", json={"name": "Mirpur Metro"})
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Mirpur Metro"
    assert renamed.json()["slug"] == "mirpur"

    # Explicit null on non-nullable field -> 422
    null_resp = await client.patch(f"/api/areas/{mirpur.id}", json={"name": None})
    assert null_resp.status_code == 422

    # Slug conflict with another area -> 409
    conflict = await client.patch(f"/api/areas/{mirpur.id}", json={"slug": "banani"})
    assert conflict.status_code == 409

    # Deactivating area removes it from public GET /api/areas
    deactivated = await client.patch(f"/api/areas/{mirpur.id}", json={"is_active": False})
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False

    clear_auth_cookie(client)
    public_areas = await client.get("/api/areas")
    assert public_areas.status_code == 200
    assert len(public_areas.json()) == 43
    assert "mirpur" not in [a["slug"] for a in public_areas.json()]
