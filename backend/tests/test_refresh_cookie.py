"""The refresh token lives in an httpOnly cookie and rotates on every use."""

import os
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password
from app.main import app
from app.models.refresh_token import RefreshToken
from app.models.user import User, UserRole
from tests.auth_helpers import COOKIE, CSRF, refresh, with_cookie
from tests.db import TestingSessionLocal

PASSWORD = "Password123!"  # allow-secret


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _override_get_db
client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture(autouse=True, scope="module")
def _no_rate_limit():
    limiter.enabled = False
    yield
    limiter.enabled = True


_seq = 0


def _user(**fields) -> str:
    global _seq
    _seq += 1
    email = f"cookie-{_seq}@refresh-smartagri.com"
    db = TestingSessionLocal()
    db.add(
        User(
            full_name="Cookie User",
            email=email,
            hashed_password=hash_password(PASSWORD),
            role=UserRole.TRADER,
            roles=[UserRole.TRADER.value],
            is_verified=True,
            **fields,
        )
    )
    db.commit()
    db.close()
    return email


def _login(email: str | None = None) -> dict:
    r = client.post("/auth/login", json={"email": email or _user(), "password": PASSWORD})
    assert r.status_code == 200, r.text
    return with_cookie(r)


def _me(session) -> int:
    client.cookies.clear()
    return client.get(
        "/auth/me", headers={"Authorization": f"Bearer {session['access_token']}"}
    ).status_code


def _age_used_at(jti_cookie_owner_email: str, seconds: int) -> None:
    """Make every used token of this user look as if it was used `seconds` ago."""
    db = TestingSessionLocal()
    user = db.query(User).filter(User.email == jti_cookie_owner_email).one()
    for row in db.query(RefreshToken).filter(RefreshToken.user_id == user.id):
        if row.used_at is not None:
            row.used_at = datetime.now(timezone.utc) - timedelta(seconds=seconds)
    db.commit()
    db.close()


def test_login_sets_an_httponly_lax_cookie_scoped_to_auth():
    os.environ["SMARTAGRI_COOKIE_SECURE"] = "true"
    try:
        r = client.post("/auth/login", json={"email": _user(), "password": PASSWORD})
    finally:
        os.environ["SMARTAGRI_COOKIE_SECURE"] = "false"
    header = r.headers["set-cookie"]
    assert header.startswith(f"{COOKIE}=")
    for flag in ("HttpOnly", "Secure", "SameSite=lax", "Path=/auth"):
        assert flag.lower() in header.lower(), header
    assert "refresh_token" not in r.json()


def test_refresh_rotates_the_token_and_the_old_one_still_has_a_grace_window():
    session = _login()
    first = refresh(client, session)
    assert first.status_code == 200
    second_cookie = first.cookies.get(COOKIE)
    assert second_cookie and second_cookie != session["refresh_cookie"]
    # The new token works, and so does the new access token.
    assert refresh(client, second_cookie).status_code == 200
    assert _me(first.json()) == 200


def test_two_tabs_refreshing_with_the_same_token_are_not_theft():
    session = _login()
    a = refresh(client, session)
    b = refresh(client, session)  # a second tab, a moment later
    assert (a.status_code, b.status_code) == (200, 200)
    assert _me(session) == 200  # nobody was signed out
    assert refresh(client, b.cookies.get(COOKIE)).status_code == 200


def test_a_reused_token_after_the_grace_window_signs_out_everything():
    email = _user()
    stolen = _login(email)
    other_device = _login(email)
    legit = refresh(client, stolen)  # the real owner refreshes
    assert legit.status_code == 200
    _age_used_at(email, 60)

    replay = refresh(client, stolen)  # a copy of the old cookie turns up
    assert replay.status_code == 401
    assert COOKIE in replay.headers["set-cookie"]  # cleared in the browser
    # The family is gone, and the user's token_version moved: every device is out.
    assert refresh(client, legit.cookies.get(COOKIE)).status_code == 401
    assert refresh(client, other_device).status_code == 401
    assert _me(other_device) == 401
    assert _me(legit.json()) == 401


def test_refresh_without_the_csrf_header_or_from_another_origin_is_refused():
    session = _login()
    cookie = {"Cookie": f"{COOKIE}={session['refresh_cookie']}"}
    client.cookies.clear()
    assert client.post("/auth/refresh", headers=cookie).status_code == 403
    bad = {**cookie, **CSRF, "Origin": "https://evil.example"}
    assert client.post("/auth/refresh", headers=bad).status_code == 403
    assert client.post("/auth/logout", headers=cookie).status_code == 403
    good = {**cookie, **CSRF, "Origin": "http://localhost:5173"}
    assert client.post("/auth/refresh", headers=good).status_code == 200


def test_a_site_serving_its_own_api_needs_no_cors_entry():
    session = _login()
    client.cookies.clear()
    own = {
        "Cookie": f"{COOKIE}={session['refresh_cookie']}",
        **CSRF,
        "Origin": "https://smartagri.example",
        "Host": "smartagri.example",
    }
    assert client.post("/auth/refresh", headers=own).status_code == 200
    other = {**own, "Origin": "https://evil.example"}
    assert client.post("/auth/refresh", headers=other).status_code == 403


def test_the_cookie_is_the_only_way_to_refresh():
    session = _login()
    client.cookies.clear()
    # Neither a body field nor a bearer header counts.
    r = client.post(
        "/auth/refresh", headers=CSRF, json={"refresh_token": session["refresh_cookie"]}
    )
    assert r.status_code == 401
    r = client.post(
        "/auth/refresh", headers={**CSRF, "Authorization": f"Bearer {session['refresh_cookie']}"}
    )
    assert r.status_code == 401


def test_logout_ends_that_sign_in_only():
    email = _user()
    here, elsewhere = _login(email), _login(email)
    client.cookies.clear()
    r = client.post(
        "/auth/logout", headers={**CSRF, "Cookie": f"{COOKIE}={here['refresh_cookie']}"}
    )
    assert r.status_code == 204
    assert COOKIE in r.headers["set-cookie"]
    assert refresh(client, here).status_code == 401
    assert refresh(client, elsewhere).status_code == 200


def test_logout_without_a_cookie_is_harmless():
    client.cookies.clear()
    assert client.post("/auth/logout", headers=CSRF).status_code == 204


def test_a_suspended_user_cannot_refresh():
    email = _user()
    session = _login(email)
    db = TestingSessionLocal()
    db.query(User).filter(User.email == email).one().is_suspended = True
    db.commit()
    db.close()
    assert refresh(client, session).status_code == 401


def test_a_token_whose_stored_row_has_expired_cannot_refresh():
    session = _login()
    db = TestingSessionLocal()
    db.query(RefreshToken).update(
        {RefreshToken.expires_at: datetime.now(timezone.utc) - timedelta(days=1)}
    )
    db.commit()
    db.close()
    assert refresh(client, session).status_code == 401


def test_logging_in_clears_out_expired_rows():
    email = _user()
    old = _login(email)
    db = TestingSessionLocal()
    db.query(RefreshToken).update(
        {RefreshToken.expires_at: datetime.now(timezone.utc) - timedelta(1)}
    )
    db.commit()
    db.close()
    _login(email)
    db = TestingSessionLocal()
    rows = (
        db.query(RefreshToken).filter(RefreshToken.expires_at < datetime.now(timezone.utc)).count()
    )
    db.close()
    assert rows == 0
    assert old["refresh_cookie"]


def test_a_password_change_ends_other_devices_but_hands_this_one_a_new_cookie():
    email = _user()
    this_device, other = _login(email), _login(email)
    client.cookies.clear()
    r = client.put(
        "/auth/me/password",
        headers={"Authorization": f"Bearer {this_device['access_token']}"},
        json={"current_password": PASSWORD, "new_password": "NewPassword456!"},  # allow-secret
    )
    assert r.status_code == 200, r.text
    assert "refresh_token" not in r.json()
    new_cookie = r.cookies.get(COOKIE)
    assert new_cookie
    assert refresh(client, other).status_code == 401
    assert refresh(client, this_device).status_code == 401
    assert refresh(client, new_cookie).status_code == 200


@pytest.mark.parametrize("value", ["", "garbage", "a.b.c"])
def test_bad_cookie_values_are_401(value):
    assert refresh(client, value).status_code == 401
