from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.constants import SESSION_COOKIE_NAME, UserRole
from app.core.deps import get_current_user
from app.core.security import (
    AuthConfigError,
    GoogleAuthUpstreamError,
    InvalidGoogleTokenError,
    create_access_token,
    verify_google_id_token,
)
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import GoogleAuthRequest, LogoutResponse, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _normalize_avatar_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if cleaned.startswith(("https://", "http://")):
        return cleaned
    return None


@router.post("/google", response_model=UserOut)
async def login_with_google(
    payload: GoogleAuthRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    try:
        idinfo = await verify_google_id_token(payload.credential)
    except AuthConfigError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on this server.",
        )
    except GoogleAuthUpstreamError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify Google token right now.",
        )
    except InvalidGoogleTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or unverified Google credential.",
        )

    email = str(idinfo["email"]).strip().lower()
    google_sub = str(idinfo["sub"]).strip()
    raw_name = idinfo.get("name")
    fallback_name = email.split("@", 1)[0]
    name = (
        raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else fallback_name
    )[:150]
    avatar_url = _normalize_avatar_url(idinfo.get("picture"))

    if settings.RESTRICT_TO_GMAIL_DOMAIN and not email.endswith("@gmail.com"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only @gmail.com accounts are allowed.",
        )

    is_configured_admin = email in settings.admin_email_set

    user = await db.scalar(
        select(User)
        .where(User.google_sub == google_sub)
        .execution_options(populate_existing=True)
    )

    if user is not None:
        if user.is_banned:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is suspended.",
            )
        user.email = email
        user.name = name
        user.avatar_url = avatar_url
        if is_configured_admin:
            user.role = UserRole.ADMIN
    else:
        user = User(
            google_sub=google_sub,
            email=email,
            name=name,
            avatar_url=avatar_url,
            role=UserRole.ADMIN if is_configured_admin else UserRole.USER,
        )
        try:
            async with db.begin_nested():
                db.add(user)
                await db.flush()
        except IntegrityError:
            user = await db.scalar(
                select(User)
                .where(User.google_sub == google_sub)
                .execution_options(populate_existing=True)
            )
            if user is None:
                raise
            if user.is_banned:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is suspended.",
                )
            user.email = email
            user.name = name
            user.avatar_url = avatar_url
            if is_configured_admin:
                user.role = UserRole.ADMIN

    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.role.value)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )

    return UserOut.model_validate(user)


@router.post("/logout", response_model=LogoutResponse)
async def logout(response: Response) -> LogoutResponse:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )
    return LogoutResponse(ok=True)


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)
