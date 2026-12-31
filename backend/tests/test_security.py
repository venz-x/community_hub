import base64
from datetime import datetime, timedelta, timezone
import json
from uuid import uuid4

from google.auth.exceptions import TransportError
import jwt
import pytest

from app.core.config import Settings, settings
from app.core.security import (
    AuthConfigError,
    GoogleAuthUpstreamError,
    InvalidGoogleTokenError,
    InvalidTokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_google_id_token,
    verify_password,
)


def test_jwt_round_trip_preserves_claims_and_expiry() -> None:
    user_id = uuid4()
    token = create_access_token(user_id=user_id, role="user")
    payload = decode_access_token(token)

    assert payload["sub"] == str(user_id)
    assert payload["role"] == "user"
    assert isinstance(payload["iat"], int)
    assert isinstance(payload["exp"], int)
    assert payload["exp"] - payload["iat"] == settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60


def test_expired_jwt_is_rejected() -> None:
    expired_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "role": "user",
            "iat": int((expired_at - timedelta(minutes=5)).timestamp()),
            "exp": int(expired_at.timestamp()),
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_tampered_signature_jwt_is_rejected() -> None:
    token = create_access_token(user_id=uuid4(), role="user")
    header, body, sig = token.split(".")
    flipped = ("A" if sig[0] != "A" else "B") + sig[1:]
    tampered = f"{header}.{body}.{flipped}"

    with pytest.raises(InvalidTokenError):
        decode_access_token(tampered)


def test_alg_none_and_wrong_algorithm_tokens_are_rejected(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "SECRET_KEY", "test-secret-key-with-sufficient-length-for-hs512-signing-0123456789")
    header_b64 = (
        base64.urlsafe_b64encode(json.dumps({"alg": "none", "typ": "JWT"}).encode())
        .rstrip(b"=")
        .decode()
    )
    exp = int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp())
    payload_b64 = (
        base64.urlsafe_b64encode(
            json.dumps({"sub": str(uuid4()), "role": "admin", "exp": exp}).encode()
        )
        .rstrip(b"=")
        .decode()
    )
    alg_none_token = f"{header_b64}.{payload_b64}."

    with pytest.raises(InvalidTokenError):
        decode_access_token(alg_none_token)

    wrong_alg = "HS512" if settings.ALGORITHM != "HS512" else "HS384"
    wrong_alg_token = jwt.encode(
        {"sub": str(uuid4()), "role": "admin", "exp": exp},
        settings.SECRET_KEY,
        algorithm=wrong_alg,
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(wrong_alg_token)


def test_non_uuid_sub_is_rejected() -> None:
    exp = int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp())
    token = jwt.encode(
        {"sub": "not-a-valid-uuid", "role": "user", "exp": exp},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_admin_email_set_parses_whitespace_casing_and_empty_entries() -> None:
    custom = Settings(
        DATABASE_HOSTNAME="localhost",
        DATABASE_USERNAME="postgres",
        DATABASE_PASSWORD="placeholder-password",
        DATABASE_NAME="community_hub",
        SECRET_KEY="placeholder-secret-key-for-unit-test",
        ADMIN_EMAILS="  Admin@Example.com , , SECOND@GMAIL.COM,  ,third@example.org  ",
    )

    assert custom.admin_email_set == {
        "admin@example.com",
        "second@gmail.com",
        "third@example.org",
    }


async def test_verify_google_id_token_raises_config_error_when_client_id_empty(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "   ")

    with pytest.raises(AuthConfigError):
        await verify_google_id_token("dummy-credential")


@pytest.mark.parametrize(
    "bad_claims",
    [
        {
            "iss": "https://evil.example.com",
            "sub": "12345",
            "email": "user@gmail.com",
            "email_verified": True,
        },
        {
            "iss": "https://accounts.google.com",
            "sub": "",
            "email": "user@gmail.com",
            "email_verified": True,
        },
        {
            "iss": "https://accounts.google.com",
            "sub": "12345",
            "email": "",
            "email_verified": True,
        },
        {
            "iss": "https://accounts.google.com",
            "sub": "12345",
            "email": "user@gmail.com",
            "email_verified": False,
        },
        {
            "iss": "https://accounts.google.com",
            "sub": "12345",
            "email": "user@gmail.com",
            "email_verified": "true",
        },
    ],
)
async def test_verify_google_id_token_rejects_invalid_claims(
    monkeypatch: pytest.MonkeyPatch,
    bad_claims: dict,
) -> None:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setattr(
        "app.core.security.google_id_token.verify_oauth2_token",
        lambda _token, _req, _aud: bad_claims,
    )

    with pytest.raises(InvalidGoogleTokenError):
        await verify_google_id_token("fake-google-token")


async def test_verify_google_id_token_maps_transport_error_to_upstream_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")

    def _raise_transport(*_args, **_kwargs):
        raise TransportError("connection timeout")

    monkeypatch.setattr(
        "app.core.security.google_id_token.verify_oauth2_token",
        _raise_transport,
    )

    with pytest.raises(GoogleAuthUpstreamError):
        await verify_google_id_token("fake-google-token")


def test_hash_and_verify_password_round_trip_with_distinct_salts() -> None:
    plain = "  Dhaka!Work#2026  "
    hash_one = hash_password(plain)
    hash_two = hash_password(plain)

    assert hash_one.startswith("scrypt$16384$8$1$")
    assert hash_two.startswith("scrypt$16384$8$1$")
    assert hash_one != hash_two
    assert verify_password(plain, hash_one) is True
    assert verify_password(plain, hash_two) is True
    assert verify_password(plain.strip(), hash_one) is False
    assert verify_password("wrong-password", hash_one) is False


@pytest.mark.parametrize(
    "malformed_hash",
    [
        "",
        "not-a-hash",
        "pbkdf2$16384$8$1$AAAA$BBBB",
        "scrypt$notanint$8$1$AAAA$BBBB",
        "scrypt$16384$8$1$not-valid-base64!!!$AAAA",
        "scrypt$16384$8$1$c2hvcnQ=$c2hvcnQ=",
        "scrypt$999$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        "scrypt$1048576$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        "scrypt$16384$99$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        "scrypt$16384$8$99$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$",
    ],
)
def test_verify_password_rejects_malformed_hashes_safely(
    malformed_hash: str,
) -> None:
    assert verify_password("any-password", malformed_hash) is False
