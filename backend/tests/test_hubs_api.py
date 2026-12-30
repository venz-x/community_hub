from datetime import timedelta
from uuid import uuid4

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import DEFAULT_CITY, UserRole, WorkerHubStatus
from app.core.query_utils import utcnow
from app.models.area import Area
from app.models.worker_hub import WorkerHub
from tests.conftest import clear_auth_cookie, make_user, set_auth_cookie


async def test_list_hubs_public_filters_escaped_like_and_pagination(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    resp = await client.get("/api/hubs")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 5
    assert len(data["items"]) == 5
    assert data["page"] == 1
    assert data["pages"] == 1

    first = data["items"][0]
    assert "area" in first and "slug" in first["area"]
    assert first["contact_links"]["tel"].startswith("tel:+8801")
    assert first["contact_links"]["whatsapp"].startswith("https://wa.me/8801")
    assert "created_by" not in first
    assert "google_sub" not in resp.text

    # Filter by area_id (Mirpur)
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    by_area = await client.get("/api/hubs", params={"area_id": mirpur.id})
    assert by_area.status_code == 200
    assert by_area.json()["total"] == 1
    assert by_area.json()["items"][0]["area"]["slug"] == "mirpur"

    # Case-insensitive skill filter (without row multiplication)
    by_skill = await client.get("/api/hubs", params={"skill": "cleaning"})
    assert by_skill.status_code == 200
    assert by_skill.json()["total"] == 3
    assert len(by_skill.json()["items"]) == 3
    assert all("Cleaning" in item["skills"] for item in by_skill.json()["items"])

    # Escaped ILIKE: literal % and _ do not match all hubs
    assert (await client.get("/api/hubs", params={"q": "%"})).json()["total"] == 0
    assert (await client.get("/api/hubs", params={"q": "_"})).json()["total"] == 0

    # Pagination
    page1 = await client.get("/api/hubs", params={"page": 1, "page_size": 2})
    page3 = await client.get("/api/hubs", params={"page": 3, "page_size": 2})
    assert page1.status_code == 200
    assert page1.json()["pages"] == 3
    assert len(page1.json()["items"]) == 2
    assert len(page3.json()["items"]) == 1


async def test_hub_status_filter_and_detail_visibility_rbac(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    admin = await make_user(db_session, role=UserRole.ADMIN)
    inactive_hub = WorkerHub(
        name="Inactive Mirpur Test Hub",
        area_id=mirpur.id,
        skills=["Cleaning"],
        coordinator_name="Test Coord",
        coordinator_phone="+8801711111111",
        status=WorkerHubStatus.INACTIVE,
        created_by=admin.id,
    )
    db_session.add(inactive_hub)
    await db_session.commit()

    # Missing UUID -> 404
    assert (await client.get(f"/api/hubs/{uuid4()}")).status_code == 404

    # Guest cannot list inactive/all or view inactive detail
    assert (await client.get("/api/hubs", params={"status": "inactive"})).status_code == 403
    assert (await client.get("/api/hubs", params={"status": "all"})).status_code == 403
    assert (await client.get(f"/api/hubs/{inactive_hub.id}")).status_code == 404

    # Regular user also blocked
    user = await make_user(db_session, role=UserRole.USER)
    set_auth_cookie(client, user)
    assert (await client.get("/api/hubs", params={"status": "inactive"})).status_code == 403
    assert (await client.get(f"/api/hubs/{inactive_hub.id}")).status_code == 404

    # Mod can view inactive list, all list, and inactive detail
    mod = await make_user(db_session, role=UserRole.MOD)
    set_auth_cookie(client, mod)
    inactive_list = await client.get("/api/hubs", params={"status": "inactive"})
    assert inactive_list.status_code == 200
    assert inactive_list.json()["total"] == 1
    all_list = await client.get("/api/hubs", params={"status": "all"})
    assert all_list.status_code == 200
    assert all_list.json()["total"] == 6
    detail = await client.get(f"/api/hubs/{inactive_hub.id}")
    assert detail.status_code == 200
    assert detail.json()["status"] == "inactive"


async def test_create_hub_rbac_validation_phone_normalization_and_skill_dedup(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    inactive_area = Area(
        city=DEFAULT_CITY,
        name="Inactive Hub Area",
        slug="inactive-hub-area",
        is_active=False,
    )
    db_session.add(inactive_area)
    await db_session.commit()

    payload = {
        "name": "Mirpur 12 Local Worker Group",
        "area_id": mirpur.id,
        "landmark": "Near Mirpur 12 Bus Stand",
        "skills": ["plumbing", "Plumbing", "electrical", "  Cleaning  "],
        "approx_workers": 14,
        "usual_hours": "7:00 AM - 6:00 PM",
        "coordinator_name": "Hasan Mia",
        "coordinator_phone": "01712-345 678",
        "notes": "Reliable neighborhood group",
    }

    # Guest -> 401
    assert (await client.post("/api/hubs", json=payload)).status_code == 401

    # Banned user -> 403
    banned = await make_user(db_session, role=UserRole.ADMIN, is_banned=True)
    set_auth_cookie(client, banned)
    assert (await client.post("/api/hubs", json=payload)).status_code == 403

    # Regular user -> 403
    user = await make_user(db_session, role=UserRole.USER)
    set_auth_cookie(client, user)
    assert (await client.post("/api/hubs", json=payload)).status_code == 403

    # Mod -> 201
    mod = await make_user(db_session, role=UserRole.MOD)
    set_auth_cookie(client, mod)
    created = await client.post("/api/hubs", json=payload)
    assert created.status_code == 201
    body = created.json()
    assert body["coordinator_phone"] == "+8801712345678"
    assert body["skills"] == ["Plumbing", "Electrical", "Cleaning"]
    assert body["contact_links"]["whatsapp"] == "https://wa.me/8801712345678"

    # Admin -> 201
    admin = await make_user(db_session, role=UserRole.ADMIN)
    set_auth_cookie(client, admin)
    admin_payload = {**payload, "name": "Admin Created Group"}
    assert (await client.post("/api/hubs", json=admin_payload)).status_code == 201

    # Invalid phone -> 422
    assert (
        await client.post("/api/hubs", json={**payload, "coordinator_phone": "01112345678"})
    ).status_code == 422

    # Unknown skill -> 422
    assert (
        await client.post("/api/hubs", json={**payload, "skills": ["Spacewalking"]})
    ).status_code == 422

    # Inactive or missing area_id -> 400
    assert (
        await client.post("/api/hubs", json={**payload, "area_id": inactive_area.id})
    ).status_code == 400
    assert (
        await client.post("/api/hubs", json={**payload, "area_id": 999999})
    ).status_code == 400


async def test_patch_hub_rbac_updated_at_bump_null_clearing_and_deactivation(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    mirpur = await db_session.scalar(select(Area).where(Area.slug == "mirpur"))
    assert mirpur is not None
    inactive_area = Area(
        city=DEFAULT_CITY,
        name="Inactive Patch Hub Area",
        slug="inactive-patch-hub-area",
        is_active=False,
    )
    db_session.add(inactive_area)
    admin = await make_user(db_session, role=UserRole.ADMIN)
    past = utcnow() - timedelta(days=2)
    hub = WorkerHub(
        name="Patchable Worker Hub",
        area_id=mirpur.id,
        landmark="Old Landmark",
        skills=["Painting"],
        approx_workers=10,
        usual_hours="8 AM - 5 PM",
        coordinator_name="Sohel Rana",
        coordinator_phone="+8801812345678",
        notes="Old notes",
        status=WorkerHubStatus.ACTIVE,
        created_by=admin.id,
        created_at=past,
        updated_at=past,
    )
    db_session.add(hub)
    await db_session.commit()

    # Regular user -> 403
    user = await make_user(db_session, role=UserRole.USER)
    set_auth_cookie(client, user)
    assert (await client.patch(f"/api/hubs/{hub.id}", json={"notes": "Nope"})).status_code == 403

    # Mod -> 200, bumps updated_at, allows clearing optional fields with explicit null
    mod = await make_user(db_session, role=UserRole.MOD)
    set_auth_cookie(client, mod)
    patched = await client.patch(
        f"/api/hubs/{hub.id}",
        json={
            "landmark": None,
            "approx_workers": None,
            "usual_hours": None,
            "notes": None,
            "status": "inactive",
        },
    )
    assert patched.status_code == 200
    body = patched.json()
    assert body["landmark"] is None
    assert body["approx_workers"] is None
    assert body["usual_hours"] is None
    assert body["notes"] is None
    assert body["status"] == "inactive"
    assert body["updated_at"] > past.isoformat()

    # Rejects explicit null on non-nullable fields
    assert (await client.patch(f"/api/hubs/{hub.id}", json={"name": None})).status_code == 422

    # Rejects inactive area_id
    assert (
        await client.patch(f"/api/hubs/{hub.id}", json={"area_id": inactive_area.id})
    ).status_code == 400

    # Deactivated hub is now hidden from guests
    clear_auth_cookie(client)
    assert (await client.get(f"/api/hubs/{hub.id}")).status_code == 404
