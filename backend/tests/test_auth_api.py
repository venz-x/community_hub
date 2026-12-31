from google.auth.exceptions import TransportError
from httpx import AsyncClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.constants import SESSION_COOKIE_NAME, UserRole
from app.core.security import hash_password
from app.models.area import Area
from app.models.job_post import JobPost
from app.models.user import User
from tests.conftest import clear_auth_cookie, make_user, set_auth_cookie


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


async def test_db_constraints_enforce_auth_method_and_case_insensitive_email(
    db_session: AsyncSession,
) -> None:
    no_auth_user = User(
        google_sub=None,
        password_hash=None,
        email="no-auth@example.com",
        name="No Auth",
    )
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(no_auth_user)
            await db_session.flush()

    first = User(
        google_sub=None,
        password_hash=hash_password("SecurePass123"),
        email="mixedcase@example.com",
        name="First User",
    )
    db_session.add(first)
    await db_session.flush()

    duplicate_case = User(
        google_sub=None,
        password_hash=hash_password("SecurePass456"),
        email="MixedCase@Example.COM",
        name="Second User",
    )
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(duplicate_case)
            await db_session.flush()


async def test_register_creates_password_user_sets_cookie_and_ignores_admin_emails(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ENV", "development")
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "aspiring.admin@example.com")

    resp = await client.post(
        "/api/auth/register",
        json={
            "name": "  Farhana Rahman  ",
            "email": "  Aspiring.Admin@Example.COM ",
            "password": "  DhakaPass123  ",
        },
    )
    assert resp.status_code == 201
    body = resp.json()

    assert body["name"] == "Farhana Rahman"
    assert body["email"] == "aspiring.admin@example.com"
    assert body["role"] == "user"
    assert body["avatar_url"] is None
    assert "password_hash" not in body
    assert "google_sub" not in body

    set_cookie = resp.headers.get("set-cookie", "").lower()
    assert f"{SESSION_COOKIE_NAME}=" in set_cookie
    assert "httponly" in set_cookie
    assert "samesite=lax" in set_cookie
    assert "path=/" in set_cookie
    assert "; secure" not in set_cookie

    stored = await db_session.scalar(
        select(User).where(User.email == "aspiring.admin@example.com")
    )
    assert stored is not None
    assert stored.google_sub is None
    assert stored.password_hash is not None
    assert stored.password_hash.startswith("scrypt$16384$8$1$")
    assert stored.role == UserRole.USER

    me_resp = await client.get("/api/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "aspiring.admin@example.com"
    assert me_resp.json()["role"] == "user"
    assert "password_hash" not in me_resp.json()
    assert "google_sub" not in me_resp.json()


async def test_register_validation_and_duplicate_conflicts(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    first = await client.post(
        "/api/auth/register",
        json={
            "name": "Kamal Hossain",
            "email": "kamal@example.com",
            "password": "Password123",
        },
    )
    assert first.status_code == 201

    # Case-insensitive duplicate email -> 409
    dup_case = await client.post(
        "/api/auth/register",
        json={
            "name": "Kamal Clone",
            "email": "KAMAL@EXAMPLE.COM",
            "password": "Password456",
        },
    )
    assert dup_case.status_code == 409
    assert "already exists" in dup_case.json()["detail"].lower()

    # Email already owned by Google account -> 409
    google_user = User(
        google_sub="sub-existing-google-owner",
        email="google.owner@gmail.com",
        name="Google Owner",
        role=UserRole.USER,
    )
    db_session.add(google_user)
    await db_session.commit()

    dup_google = await client.post(
        "/api/auth/register",
        json={
            "name": "Imposter",
            "email": "Google.Owner@Gmail.com",
            "password": "Password789",
        },
    )
    assert dup_google.status_code == 409

    # Validation errors -> 422
    bad_payloads = [
        {"name": "Valid Name", "email": "shortpw@example.com", "password": "1234567"},
        {"name": "Valid Name", "email": "blankpw@example.com", "password": "        "},
        {"name": "Valid Name", "email": "not-an-email", "password": "Password123"},
        {"name": "A", "email": "shortname@example.com", "password": "Password123"},
        {
            "name": "Valid Name",
            "email": "extra@example.com",
            "password": "Password123",
            "role": "admin",
        },
    ]
    for payload in bad_payloads:
        resp = await client.post("/api/auth/register", json=payload)
        assert resp.status_code == 422


async def test_login_with_email_success_and_error_cases(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    reg = await client.post(
        "/api/auth/register",
        json={
            "name": "Mitu Akter",
            "email": "mitu@example.com",
            "password": "  MituSecret!99  ",
        },
    )
    assert reg.status_code == 201
    clear_auth_cookie(client)

    # Case-insensitive email & preserved spaces in password -> 200
    ok_resp = await client.post(
        "/api/auth/login",
        json={"email": "  MITU@Example.COM ", "password": "  MituSecret!99  "},
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["email"] == "mitu@example.com"
    assert "password_hash" not in ok_resp.json()
    assert "google_sub" not in ok_resp.json()
    assert SESSION_COOKIE_NAME in ok_resp.headers.get("set-cookie", "")

    me_resp = await client.get("/api/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "mitu@example.com"

    clear_auth_cookie(client)

    # Wrong password -> 401
    wrong_pw = await client.post(
        "/api/auth/login",
        json={"email": "mitu@example.com", "password": "MituSecret!99"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.json()["detail"] == "Invalid email or password."
    assert "set-cookie" not in wrong_pw.headers

    # Unknown email -> exact same 401
    unknown = await client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "SomePassword123"},
    )
    assert unknown.status_code == 401
    assert unknown.json()["detail"] == "Invalid email or password."
    assert "set-cookie" not in unknown.headers

    # Google-only account trying password login -> exact same 401
    google_only = User(
        google_sub="sub-google-only-login-check",
        email="google.only@gmail.com",
        name="Google Only",
        role=UserRole.USER,
    )
    db_session.add(google_only)
    await db_session.commit()

    google_pw = await client.post(
        "/api/auth/login",
        json={"email": "google.only@gmail.com", "password": "SomePassword123"},
    )
    assert google_pw.status_code == 401
    assert google_pw.json()["detail"] == "Invalid email or password."
    assert "set-cookie" not in google_pw.headers

    # Banned password user with right password -> 403
    stored_mitu = await db_session.scalar(
        select(User).where(User.email == "mitu@example.com")
    )
    assert stored_mitu is not None
    stored_mitu.is_banned = True
    await db_session.commit()

    banned_resp = await client.post(
        "/api/auth/login",
        json={"email": "mitu@example.com", "password": "  MituSecret!99  "},
    )
    assert banned_resp.status_code == 403
    assert banned_resp.json()["detail"] == "Your account has been suspended."
    assert "set-cookie" not in banned_resp.headers


async def test_google_login_returns_409_when_email_owned_by_password_account(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    reg = await client.post(
        "/api/auth/register",
        json={
            "name": "Shafiqul Islam",
            "email": "shafiq@gmail.com",
            "password": "Password123",
        },
    )
    assert reg.status_code == 201
    clear_auth_cookie(client)

    _mock_google_claims(
        monkeypatch,
        sub="sub-new-google-conflict",
        email="Shafiq@Gmail.com",
        name="Shafiqul Islam",
        email_verified=True,
    )
    conflict = await client.post("/api/auth/google", json={"credential": "tok-conflict"})
    assert conflict.status_code == 409
    assert "email and password" in conflict.json()["detail"].lower()
    assert "set-cookie" not in conflict.headers

    # Returning Google user changing email to one owned by a password account -> 409
    _mock_google_claims(
        monkeypatch,
        sub="sub-returning-conflict",
        email="original.google@gmail.com",
        name="Original Google",
        email_verified=True,
    )
    first_google = await client.post("/api/auth/google", json={"credential": "tok-orig"})
    assert first_google.status_code == 200
    clear_auth_cookie(client)

    _mock_google_claims(
        monkeypatch,
        sub="sub-returning-conflict",
        email="shafiq@gmail.com",
        name="Original Google",
        email_verified=True,
    )
    returning_conflict = await client.post(
        "/api/auth/google", json={"credential": "tok-returning-conflict"}
    )
    assert returning_conflict.status_code == 409
    assert "set-cookie" not in returning_conflict.headers


async def test_email_password_user_full_feature_and_privacy_checks(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    area = await db_session.scalar(select(Area).where(Area.is_active.is_(True)).limit(1))
    assert area is not None

    # Register an email/password user
    reg = await client.post(
        "/api/auth/register",
        json={
            "name": "Nayeem Chowdhury",
            "email": "nayeem@example.com",
            "password": "StrongPassword2026",
        },
    )
    assert reg.status_code == 201
    nayeem_id = reg.json()["id"]

    # Create a job post -> 201
    job_resp = await client.post(
        "/api/jobs",
        json={
            "title": "Need helper for Dhanmondi office setup",
            "description": "Moving desks and arranging boxes for one afternoon.",
            "category": "Moving / Loading",
            "area_id": area.id,
            "landmark": "Near Road 27",
            "pay_amount": 850,
            "pay_unit": "day",
            "is_negotiable": True,
            "workers_needed": 1,
            "contact_phone": "01711223344",
            "show_phone_publicly": False,
        },
    )
    assert job_resp.status_code == 201
    job_id = job_resp.json()["id"]

    # Fetch /api/me/posts -> includes newly created job
    my_posts = await client.get("/api/me/posts")
    assert my_posts.status_code == 200
    assert any(item["id"] == job_id for item in my_posts.json()["items"])

    # Create another user's job so Nayeem can reply to it -> 201
    other_author = await make_user(db_session, name="Other Poster")
    other_job = JobPost(
        title="Plumbing check in Mirpur",
        description="Fix a leaking bathroom tap.",
        category="Plumbing",
        area_id=area.id,
        landmark="Mirpur 10",
        pay_amount=500,
        pay_unit="fixed",
        is_negotiable=False,
        workers_needed=1,
        contact_phone="+8801811223344",
        show_phone_publicly=False,
        author_id=other_author.id,
    )
    db_session.add(other_job)
    await db_session.commit()
    await db_session.refresh(other_job)

    reply_resp = await client.post(
        f"/api/jobs/{other_job.id}/replies",
        json={
            "display_name": "Nayeem C.",
            "phone": "01755667788",
            "note": "Available today afternoon.",
            "agrees_to_pay": True,
        },
    )
    assert reply_resp.status_code == 201

    # Privacy checks: password_hash never appears in any endpoint or share HTML
    stored_nayeem = await db_session.scalar(
        select(User).where(User.email == "nayeem@example.com")
    )
    assert stored_nayeem is not None
    raw_hash = stored_nayeem.password_hash
    assert raw_hash is not None

    me_resp = await client.get("/api/auth/me")
    jobs_resp = await client.get("/api/jobs")
    replies_resp = await client.get(f"/api/jobs/{other_job.id}/replies")
    share_resp = await client.get(f"/s/jobs/{job_id}")

    admin_user = await make_user(db_session, role=UserRole.ADMIN, name="Audit Admin")
    set_auth_cookie(client, admin_user)
    admin_users_resp = await client.get("/api/admin/users", params={"q": "nayeem@example.com"})
    assert admin_users_resp.status_code == 200
    assert any(u["id"] == nayeem_id for u in admin_users_resp.json()["items"])

    for checked in (me_resp, jobs_resp, replies_resp, share_resp, admin_users_resp):
        assert checked.status_code == 200
        assert "password_hash" not in checked.text
        assert raw_hash not in checked.text
        assert "scrypt$" not in checked.text
