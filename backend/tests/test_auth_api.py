from google.auth.exceptions import TransportError
from httpx import AsyncClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.constants import SESSION_COOKIE_NAME, UserRole
from app.models.user import User


def _mock_google_claims(
    monkeypatch: pytest.MonkeyPatch,
    *,
    sub: str = "google-sub-test-001",
    email: str = "worker.dhaka@gmail.com",
    name: str = "Rahim Uddin",
    picture: str | None = "https://example.com/avatar.png",
    email_verified: bool = True,
    iss: str = "https://accounts.google.com",
) -> None:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    claims = {
        "iss": iss,
        "sub": sub,
        "email": email,
        "name": name,
        "picture": picture,
        "email_verified": email_verified,
    }
    monkeypatch.setattr(
        "app.core.security.google_id_token.verify_oauth2_token",
        lambda _token, _req, _aud: claims,
    )


async def test_health_endpoint_remains_healthy(client: AsyncClient) -> None:
    resp = await client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.json()["database"] == "connected"


async def test_google_login_returns_503_when_client_id_not_configured(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    resp = await client.post("/api/auth/google", json={"credential": "some-token"})

    assert resp.status_code == 503
    assert "set-cookie" not in resp.headers


async def test_google_login_returns_401_on_invalid_or_unverified_token_without_cookie(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_google_claims(monkeypatch, email_verified=False)
    resp = await client.post("/api/auth/google", json={"credential": "unverified-token"})

    assert resp.status_code == 401
    assert "set-cookie" not in resp.headers


async def test_google_login_returns_503_on_transport_error(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id")

    def _raise_transport(*_args, **_kwargs):
        raise TransportError("upstream unavailable")

    monkeypatch.setattr(
        "app.core.security.google_id_token.verify_oauth2_token",
        _raise_transport,
    )
    resp = await client.post("/api/auth/google", json={"credential": "some-token"})

    assert resp.status_code == 503
    assert "set-cookie" not in resp.headers


async def test_google_login_enforces_optional_gmail_domain_restriction(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "RESTRICT_TO_GMAIL_DOMAIN", True)
    _mock_google_claims(monkeypatch, sub="sub-domain-1", email="user@company.org")
    rejected = await client.post("/api/auth/google", json={"credential": "tok-org"})
    assert rejected.status_code == 403
    assert "set-cookie" not in rejected.headers

    _mock_google_claims(monkeypatch, sub="sub-domain-2", email="user@gmail.com")
    accepted_gmail = await client.post("/api/auth/google", json={"credential": "tok-gmail"})
    assert accepted_gmail.status_code == 200

    monkeypatch.setattr(settings, "RESTRICT_TO_GMAIL_DOMAIN", False)
    _mock_google_claims(monkeypatch, sub="sub-domain-3", email="user@company.org")
    accepted_org = await client.post("/api/auth/google", json={"credential": "tok-org-ok"})
    assert accepted_org.status_code == 200


async def test_first_time_login_creates_user_and_sets_expected_cookie_attributes(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ENV", "development")
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "")
    _mock_google_claims(
        monkeypatch,
        sub="sub-first-login-001",
        email="First.User@Gmail.com",
        name="Tariqul Islam",
        picture="https://example.com/tariq.png",
    )

    resp = await client.post("/api/auth/google", json={"credential": "valid-tok"})
    assert resp.status_code == 200
    body = resp.json()

    assert body["email"] == "first.user@gmail.com"
    assert body["name"] == "Tariqul Islam"
    assert body["role"] == "user"
    assert body["avatar_url"] == "https://example.com/tariq.png"
    assert "google_sub" not in body
    assert "access_token" not in body
    assert "token" not in body

    set_cookie = resp.headers.get("set-cookie", "")
    assert f"{SESSION_COOKIE_NAME}=" in set_cookie
    assert "httponly" in set_cookie.lower()
    assert "samesite=lax" in set_cookie.lower()
    assert "path=/" in set_cookie.lower()
    assert "; secure" not in set_cookie.lower()

    # Ensure the raw JWT value never appears in the JSON body
    cookie_token = client.cookies.get(SESSION_COOKIE_NAME)
    assert cookie_token is not None
    assert cookie_token not in resp.text

    # In production, Secure attribute must be present
    monkeypatch.setattr(settings, "ENV", "production")
    prod_resp = await client.post("/api/auth/google", json={"credential": "valid-tok"})
    assert prod_resp.status_code == 200
    prod_cookie = prod_resp.headers.get("set-cookie", "")
    assert "; secure" in prod_cookie.lower()

    stored = await db_session.scalar(
        select(User).where(User.google_sub == "sub-first-login-001")
    )
    assert stored is not None
    assert stored.email == "first.user@gmail.com"


async def test_returning_login_matches_by_google_sub_and_updates_changed_email(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_google_claims(
        monkeypatch,
        sub="sub-returning-001",
        email="old.email@gmail.com",
        name="Old Name",
    )
    first = await client.post("/api/auth/google", json={"credential": "tok-1"})
    assert first.status_code == 200
    user_id = first.json()["id"]

    _mock_google_claims(
        monkeypatch,
        sub="sub-returning-001",
        email="new.email@gmail.com",
        name="Updated Name",
        picture="https://example.com/updated.png",
    )
    second = await client.post("/api/auth/google", json={"credential": "tok-2"})
    assert second.status_code == 200
    assert second.json()["id"] == user_id
    assert second.json()["email"] == "new.email@gmail.com"
    assert second.json()["name"] == "Updated Name"

    count = await db_session.scalar(
        select(func.count(User.id)).where(User.google_sub == "sub-returning-001")
    )
    assert count == 1


async def test_admin_emails_promotes_without_demoting_existing_mod_or_admin(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "boss@gmail.com")
    _mock_google_claims(monkeypatch, sub="sub-boss-1", email="BOSS@gmail.com", name="Boss")
    promoted = await client.post("/api/auth/google", json={"credential": "tok-boss"})
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "admin"

    # Removing boss from ADMIN_EMAILS must NOT demote an existing admin
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "")
    still_admin = await client.post("/api/auth/google", json={"credential": "tok-boss-2"})
    assert still_admin.status_code == 200
    assert still_admin.json()["role"] == "admin"

    # An existing moderator not in ADMIN_EMAILS must remain a moderator
    mod_user = User(
        google_sub="sub-mod-keep",
        email="mod@gmail.com",
        name="Local Mod",
        role=UserRole.MOD,
    )
    db_session.add(mod_user)
    await db_session.commit()

    _mock_google_claims(monkeypatch, sub="sub-mod-keep", email="mod@gmail.com", name="Local Mod")
    mod_resp = await client.post("/api/auth/google", json={"credential": "tok-mod"})
    assert mod_resp.status_code == 200
    assert mod_resp.json()["role"] == "mod"


async def test_banned_user_cannot_log_in_and_gets_no_cookie(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    banned_user = User(
        google_sub="sub-banned-login",
        email="banned@gmail.com",
        name="Banned User",
        role=UserRole.USER,
        is_banned=True,
    )
    db_session.add(banned_user)
    await db_session.commit()

    _mock_google_claims(
        monkeypatch,
        sub="sub-banned-login",
        email="banned@gmail.com",
        name="Banned User",
    )
    resp = await client.post("/api/auth/google", json={"credential": "tok-banned"})
    assert resp.status_code == 403
    assert "set-cookie" not in resp.headers


async def test_auth_me_handles_missing_tampered_valid_ban_and_live_role_updates(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 1. No cookie -> 401
    unauth = await client.get("/api/auth/me")
    assert unauth.status_code == 401

    # 2. Tampered cookie -> 401
    client.cookies.set(SESSION_COOKIE_NAME, "not.a.valid.jwt")
    tampered = await client.get("/api/auth/me")
    assert tampered.status_code == 401
    client.cookies.clear()

    # 3. Valid login -> /api/auth/me returns 200
    _mock_google_claims(monkeypatch, sub="sub-live-me", email="live.me@gmail.com", name="Live User")
    login_resp = await client.post("/api/auth/google", json={"credential": "tok-live"})
    assert login_resp.status_code == 200

    me_resp = await client.get("/api/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "live.me@gmail.com"
    assert me_resp.json()["role"] == "user"
    assert "google_sub" not in me_resp.json()

    # 4. Mid-session role change in DB immediately reflects on /api/auth/me (not stale JWT role)
    db_user = await db_session.scalar(select(User).where(User.google_sub == "sub-live-me"))
    assert db_user is not None
    db_user.role = UserRole.MOD
    await db_session.commit()

    me_promoted = await client.get("/api/auth/me")
    assert me_promoted.status_code == 200
    assert me_promoted.json()["role"] == "mod"

    # 5. Mid-session ban immediately returns 403 on /api/auth/me
    db_user.is_banned = True
    await db_session.commit()

    me_banned = await client.get("/api/auth/me")
    assert me_banned.status_code == 403


async def test_logout_clears_session_cookie(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ENV", "development")
    _mock_google_claims(monkeypatch, sub="sub-logout-1", email="logout@gmail.com", name="Logout User")
    login_resp = await client.post("/api/auth/google", json={"credential": "tok-logout"})
    assert login_resp.status_code == 200

    logout_resp = await client.post("/api/auth/logout")
    assert logout_resp.status_code == 200
    assert logout_resp.json() == {"ok": True}

    set_cookie = logout_resp.headers.get("set-cookie", "").lower()
    assert f"{SESSION_COOKIE_NAME}=" in set_cookie
    assert "max-age=0" in set_cookie or "expires=" in set_cookie
    assert "httponly" in set_cookie
    assert "samesite=lax" in set_cookie
    assert "path=/" in set_cookie
    assert "; secure" not in set_cookie

    # Production logout must include Secure to match production cookie attributes
    monkeypatch.setattr(settings, "ENV", "production")
    prod_logout = await client.post("/api/auth/logout")
    assert prod_logout.status_code == 200
    assert "; secure" in prod_logout.headers.get("set-cookie", "").lower()


async def test_duplicate_google_sub_raises_integrity_error_in_postgres(
    db_session: AsyncSession,
) -> None:
    user_one = User(
        google_sub="sub-unique-constraint-test",
        email="dup1@gmail.com",
        name="User One",
    )
    db_session.add(user_one)
    await db_session.flush()

    user_two = User(
        google_sub="sub-unique-constraint-test",
        email="dup2@gmail.com",
        name="User Two",
    )
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(user_two)
            await db_session.flush()
