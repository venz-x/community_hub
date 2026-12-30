from collections.abc import Callable
from uuid import UUID

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import SESSION_COOKIE_NAME, UserRole
from app.core.security import InvalidTokenError, decode_access_token
from app.db.session import get_db
from app.models.user import User


async def _load_user_from_cookie(request: Request, db: AsyncSession) -> User | None:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return None

    try:
        payload = decode_access_token(token)
        user_id = UUID(payload["sub"])
    except (InvalidTokenError, ValueError, KeyError, TypeError):
        return None

    return await db.scalar(
        select(User)
        .where(User.id == user_id)
        .execution_options(populate_existing=True)
    )


async def get_optional_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User | None:
    user = await _load_user_from_cookie(request, db)
    if user is None or user.is_banned:
        return None
    return user


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User:
    user = await _load_user_from_cookie(request, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    if user.is_banned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended.",
        )
    return user


def require_roles(*allowed_roles: UserRole) -> Callable[..., User]:
    allowed = frozenset(allowed_roles)

    async def _require_role(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions.",
            )
        return user

    return _require_role


require_mod_or_admin = require_roles(UserRole.MOD, UserRole.ADMIN)
require_admin = require_roles(UserRole.ADMIN)
