from collections.abc import AsyncGenerator

from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import SESSION_COOKIE_NAME, UserRole
from app.core.deps import (
    get_current_user,
    get_optional_user,
    require_admin,
    require_mod_or_admin,
)
from app.core.security import create_access_token
from app.db.session import get_db
from app.models.user import User


def _build_rbac_test_app() -> FastAPI:
    test_app = FastAPI()

    @test_app.get("/optional")
    async def optional_route(user: User | None = Depends(get_optional_user)):
        return {"user_id": str(user.id) if user is not None else None}

    @test_app.get("/auth")
    async def auth_route(user: User = Depends(get_current_user)):
        return {"user_id": str(user.id), "role": user.role.value}

    @test_app.get("/mod")
    async def mod_route(user: User = Depends(require_mod_or_admin)):
        return {"user_id": str(user.id), "role": user.role.value}

    @test_app.get("/admin")
    async def admin_route(user: User = Depends(require_admin)):
        return {"user_id": str(user.id), "role": user.role.value}

    return test_app


@pytest.fixture
async def rbac_client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    test_app = _build_rbac_test_app()

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    test_app.dependency_overrides[get_db] = _override_get_db
    try:
        async with AsyncClient(
            transport=ASGITransport(app=test_app),
            base_url="http://test",
        ) as async_client:
            yield async_client
    finally:
        test_app.dependency_overrides.clear()


async def _create_user_and_cookie(
    db_session: AsyncSession,
    *,
    sub: str,
    email: str,
    role: UserRole,
    is_banned: bool = False,
) -> tuple[User, dict[str, str]]:
    user = User(
        google_sub=sub,
        email=email,
        name=f"Test {role.value}",
        role=role,
        is_banned=is_banned,
    )
    db_session.add(user)
    await db_session.commit()
    token = create_access_token(user.id, user.role.value)
    return user, {"cookie": f"{SESSION_COOKIE_NAME}={token}"}


async def test_rbac_matrix_across_guest_user_mod_admin_and_banned(
    rbac_client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    regular_user, user_headers = await _create_user_and_cookie(
        db_session, sub="rbac-sub-user", email="rbac.user@gmail.com", role=UserRole.USER
    )
    mod_user, mod_headers = await _create_user_and_cookie(
        db_session, sub="rbac-sub-mod", email="rbac.mod@gmail.com", role=UserRole.MOD
    )
    admin_user, admin_headers = await _create_user_and_cookie(
        db_session, sub="rbac-sub-admin", email="rbac.admin@gmail.com", role=UserRole.ADMIN
    )
    _banned_user, banned_headers = await _create_user_and_cookie(
        db_session,
        sub="rbac-sub-banned",
        email="rbac.banned@gmail.com",
        role=UserRole.ADMIN,
        is_banned=True,
    )

    # 1. Optional route
    guest_opt = await rbac_client.get("/optional")
    assert guest_opt.status_code == 200
    assert guest_opt.json() == {"user_id": None}

    banned_opt = await rbac_client.get("/optional", headers=banned_headers)
    assert banned_opt.status_code == 200
    assert banned_opt.json() == {"user_id": None}

    user_opt = await rbac_client.get("/optional", headers=user_headers)
    assert user_opt.status_code == 200
    assert user_opt.json() == {"user_id": str(regular_user.id)}

    # 2. Authenticated route
    assert (await rbac_client.get("/auth")).status_code == 401
    assert (await rbac_client.get("/auth", headers=banned_headers)).status_code == 403
    assert (await rbac_client.get("/auth", headers=user_headers)).status_code == 200
    assert (await rbac_client.get("/auth", headers=mod_headers)).status_code == 200
    assert (await rbac_client.get("/auth", headers=admin_headers)).status_code == 200

    # 3. Mod or Admin route
    assert (await rbac_client.get("/mod")).status_code == 401
    assert (await rbac_client.get("/mod", headers=banned_headers)).status_code == 403
    assert (await rbac_client.get("/mod", headers=user_headers)).status_code == 403

    mod_resp = await rbac_client.get("/mod", headers=mod_headers)
    assert mod_resp.status_code == 200
    assert mod_resp.json()["user_id"] == str(mod_user.id)

    admin_mod_resp = await rbac_client.get("/mod", headers=admin_headers)
    assert admin_mod_resp.status_code == 200
    assert admin_mod_resp.json()["user_id"] == str(admin_user.id)

    # 4. Admin-only route
    assert (await rbac_client.get("/admin")).status_code == 401
    assert (await rbac_client.get("/admin", headers=banned_headers)).status_code == 403
    assert (await rbac_client.get("/admin", headers=user_headers)).status_code == 403
    assert (await rbac_client.get("/admin", headers=mod_headers)).status_code == 403

    admin_resp = await rbac_client.get("/admin", headers=admin_headers)
    assert admin_resp.status_code == 200
    assert admin_resp.json()["user_id"] == str(admin_user.id)
