import base64
import binascii
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from typing import Any
from uuid import UUID

from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
import jwt
from starlette.concurrency import run_in_threadpool

from app.core.config import settings

VALID_GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")

_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32
_SCRYPT_SALT_BYTES = 16
_SCRYPT_MAXMEM = 64 * 1024 * 1024
_SCRYPT_MIN_N = 2**10
_SCRYPT_MAX_N = 2**18
_SCRYPT_MAX_R = 16
_SCRYPT_MAX_P = 4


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


def hash_password(plain: str) -> str:
    salt = secrets.token_bytes(_SCRYPT_SALT_BYTES)
    digest = hashlib.scrypt(
        plain.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
        maxmem=_SCRYPT_MAXMEM,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    digest_b64 = base64.b64encode(digest).decode("ascii")
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt_b64}${digest_b64}"


def verify_password(plain: str, stored_hash: str) -> bool:
    if not isinstance(plain, str) or not isinstance(stored_hash, str) or not stored_hash:
        return False

    parts = stored_hash.split("$")
    if len(parts) != 6:
        return False

    algo, n_str, r_str, p_str, salt_b64, digest_b64 = parts
    if algo != "scrypt":
        return False

    try:
        n = int(n_str)
        r = int(r_str)
        p = int(p_str)
    except ValueError:
        return False

    if (
        n < _SCRYPT_MIN_N
        or n > _SCRYPT_MAX_N
        or (n & (n - 1)) != 0
        or not (1 <= r <= _SCRYPT_MAX_R)
        or not (1 <= p <= _SCRYPT_MAX_P)
        or 128 * n * r * p > _SCRYPT_MAXMEM
    ):
        return False

    try:
        salt = base64.b64decode(salt_b64.encode("ascii"), validate=True)
        expected_digest = base64.b64decode(digest_b64.encode("ascii"), validate=True)
    except (binascii.Error, ValueError, UnicodeEncodeError):
        return False

    if len(salt) < _SCRYPT_SALT_BYTES or not (16 <= len(expected_digest) <= 64):
        return False

    try:
        derived = hashlib.scrypt(
            plain.encode("utf-8"),
            salt=salt,
            n=n,
            r=r,
            p=p,
            dklen=len(expected_digest),
            maxmem=_SCRYPT_MAXMEM,
        )
    except (ValueError, OverflowError):
        return False

    return hmac.compare_digest(derived, expected_digest)


_DUMMY_PASSWORD_HASH: str = hash_password("kajkhoj-dummy-timing-guard-password")
