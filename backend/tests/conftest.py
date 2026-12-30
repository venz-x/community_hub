from collections.abc import AsyncGenerator
from uuid import uuid4

from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core.config import settings
from app.core.constants import SESSION_COOKIE_NAME, UserRole
from app.core.security import create_access_token
from app.db.session import get_db
from app.main import app
from app.models.user import User


async def make_user(
    db_session: AsyncSession,
    *,
    role: UserRole = UserRole.USER,
    is_banned: bool = False,
    name: str | None = None,
    email: str | None = None,
    sub: str | None = None,
) -> User:
    suffix = uuid4().hex[:10]
    user = User(
        google_sub=sub or f"test-sub-{suffix}",
        email=email or f"user-{suffix}@gmail.com",
        name=name or f"Test User {suffix}",
        role=role,
        is_banned=is_banned,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


def set_auth_cookie(client: AsyncClient, user: User) -> str:
    token = create_access_token(user.id, user.role.value)
    client.cookies.set(SESSION_COOKIE_NAME, token)
    return token


def clear_auth_cookie(client: AsyncClient) -> None:
    client.cookies.clear()


@pytest.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine(settings.database_url, poolclass=pool.NullPool)
    async with engine.connect() as conn:
        trans = await conn.begin()
        session = AsyncSession(
            bind=conn,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        try:
            yield session
        finally:
            await session.close()
            await trans.rollback()
    await engine.dispose()


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
        ) as async_client:
            yield async_client
    finally:
        app.dependency_overrides.clear()
