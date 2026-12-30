from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
import jwt
from starlette.concurrency import run_in_threadpool

from app.core.config import settings

VALID_GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")


class InvalidTokenError(Exception):
    """Raised when a session JWT is invalid, expired, or malformed."""


class AuthConfigError(Exception):
    """Raised when server-side Google Sign-In configuration is missing."""


class InvalidGoogleTokenError(Exception):
    """Raised when a Google ID token fails signature or claim validation."""


class GoogleAuthUpstreamError(Exception):
    """Raised when Google's verification keys cannot be reached."""


def create_access_token(user_id: UUID, role: str) -> str:
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    if not isinstance(token, str) or not token.strip():
        raise InvalidTokenError("Invalid or expired session token.")

    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["sub", "exp"]},
        )
    except jwt.PyJWTError as exc:
        raise InvalidTokenError("Invalid or expired session token.") from exc

    sub = payload.get("sub")
    if not isinstance(sub, str):
        raise InvalidTokenError("Invalid token subject.")

    try:
        UUID(sub)
    except (ValueError, TypeError) as exc:
        raise InvalidTokenError("Invalid token subject.") from exc

    return payload


def verify_google_id_token_sync(credential: str) -> dict[str, Any]:
    client_id = settings.GOOGLE_CLIENT_ID.strip()
    if not client_id:
        raise AuthConfigError("Google Sign-In is not configured on this server.")

    try:
        idinfo = google_id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            client_id,
        )
    except TransportError as exc:
        raise GoogleAuthUpstreamError("Unable to verify Google token right now.") from exc
    except (ValueError, GoogleAuthError) as exc:
        raise InvalidGoogleTokenError("Invalid or unverified Google credential.") from exc

    if not isinstance(idinfo, dict):
        raise InvalidGoogleTokenError("Invalid or unverified Google credential.")

    if idinfo.get("iss") not in VALID_GOOGLE_ISSUERS:
        raise InvalidGoogleTokenError("Invalid Google token issuer.")

    if not idinfo.get("sub") or not idinfo.get("email"):
        raise InvalidGoogleTokenError("Missing required Google account claims.")

    if idinfo.get("email_verified") is not True:
        raise InvalidGoogleTokenError("Google account email is not verified.")

    return idinfo


async def verify_google_id_token(credential: str) -> dict[str, Any]:
    return await run_in_threadpool(verify_google_id_token_sync, credential)
