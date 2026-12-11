"""Authenticator-app (TOTP) sign-in for admins."""

import time
from datetime import datetime, timedelta, timezone

import pyotp
import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password
from app.main import app
from app.models.admin_mfa import AdminMfa, AdminRecoveryCode
from app.models.user import User, UserRole
from app.services import mfa
from app.services.auth import ensure_admin_user
from tests.auth_helpers import COOKIE, CSRF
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


def _account(role: UserRole = UserRole.ADMIN) -> str:
    global _seq
    _seq += 1
    email = f"mfa-{_seq}@mfa-smartagri.com"
    with TestingSessionLocal() as db:
        db.add(
            User(
                full_name="Mfa User",
                email=email,
                hashed_password=hash_password(PASSWORD),
                role=role,
                roles=[role.value],
                is_verified=True,
            )
        )
        db.commit()
    return email


def _login(email: str):
    client.cookies.clear()
    return client.post("/auth/login", json={"email": email, "password": PASSWORD})


def _bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _enrol(email: str) -> tuple[str, list[str]]:
    """Enrol through the API. Returns the secret and the recovery codes."""
    token = _login(email).json()["access_token"]
    setup = client.post("/auth/mfa/setup", headers=_bearer(token))
    assert setup.status_code == 200, setup.text
    secret = setup.json()["secret"]
    done = client.post(
        "/auth/mfa/enable", json={"code": pyotp.TOTP(secret).now()}, headers=_bearer(token)
    )
    assert done.status_code == 200, done.text
    return secret, done.json()["recovery_codes"]


def _pending(email: str) -> str:
    r = _login(email)
    assert r.status_code == 200, r.text
    assert r.json()["mfa_required"] is True
    return r.json()["mfa_token"]


def _row(email: str) -> AdminMfa:
    with TestingSessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        return db.query(AdminMfa).filter(AdminMfa.user_id == user.id).one()


def _row_count(email: str) -> tuple[int, int]:
    with TestingSessionLocal() as db:
        uid = db.query(User).filter(User.email == email).one().id
        return (
            db.query(AdminMfa).filter(AdminMfa.user_id == uid).count(),
            db.query(AdminRecoveryCode).filter(AdminRecoveryCode.user_id == uid).count(),
        )


def _next_code(secret: str) -> str:
    """A code from the next 30-second step: valid inside the window, never the one just used."""
    return pyotp.TOTP(secret).at(time.time() + 30)


# ── Nothing changes until an admin enrols ─────────────────────────────────────


def test_an_admin_who_has_not_enrolled_signs_in_with_the_password_alone():
    r = _login(_account())
    assert r.status_code == 200
    assert "access_token" in r.json() and "mfa_required" not in r.json()
    assert r.cookies.get(COOKIE)


def test_only_admins_can_enrol():
    token = _login(_account(UserRole.TRADER)).json()["access_token"]
    assert client.post("/auth/mfa/setup", headers=_bearer(token)).status_code == 403
    assert client.get("/auth/mfa", headers=_bearer(token)).status_code == 403


def test_setup_alone_does_not_switch_it_on():
    email = _account()
    token = _login(email).json()["access_token"]
    setup = client.post("/auth/mfa/setup", headers=_bearer(token)).json()
    assert setup["otpauth_uri"].startswith("otpauth://totp/")
    assert "SmartAgri" in setup["otpauth_uri"]
    assert client.get("/auth/mfa", headers=_bearer(token)).json()["enabled"] is False
    # Still password-only: a half-finished setup cannot lock the admin out.
    assert "access_token" in _login(email).json()


def test_enabling_needs_a_working_code():
    token = _login(_account()).json()["access_token"]
    client.post("/auth/mfa/setup", headers=_bearer(token))
    bad = client.post("/auth/mfa/enable", json={"code": "000000"}, headers=_bearer(token))
    assert bad.status_code == 400
    assert client.get("/auth/mfa", headers=_bearer(token)).json()["enabled"] is False


def test_enabling_returns_ten_recovery_codes_once():
    email = _account()
    _, codes = _enrol(email)
    assert len(codes) == 10 and len(set(codes)) == 10
    token = client.post(
        "/auth/login/mfa", json={"mfa_token": _pending(email), "code": codes[0]}
    ).json()["access_token"]
    status_ = client.get("/auth/mfa", headers=_bearer(token)).json()
    assert status_ == {"enabled": True, "recovery_codes_left": 9}


# ── Two-step sign-in ──────────────────────────────────────────────────────────


def test_after_enrolling_the_password_alone_gives_no_token_and_no_cookie():
    email = _account()
    _enrol(email)
    r = _login(email)
    assert r.status_code == 200
    body = r.json()
    assert body["mfa_required"] is True and "access_token" not in body
    assert r.cookies.get(COOKIE) is None


def test_a_correct_code_completes_the_sign_in():
    email = _account()
    secret, _ = _enrol(email)
    r = client.post(
        "/auth/login/mfa", json={"mfa_token": _pending(email), "code": _next_code(secret)}
    )
    assert r.status_code == 200, r.text
    assert r.json()["redirect_to"] == "/admin/dashboard"
    assert r.cookies.get(COOKIE)
    assert client.get("/auth/me", headers=_bearer(r.json()["access_token"])).status_code == 200


def test_a_wrong_code_is_refused():
    email = _account()
    _enrol(email)
    r = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": "000000"})
    assert r.status_code == 401
    assert r.cookies.get(COOKIE) is None


def test_a_code_cannot_be_used_twice():
    email = _account()
    secret, _ = _enrol(email)
    code = _next_code(secret)
    first = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": code})
    assert first.status_code == 200
    again = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": code})
    assert again.status_code == 401


def test_the_code_used_to_enrol_cannot_be_replayed_to_sign_in():
    email = _account()
    token = _login(email).json()["access_token"]
    secret = client.post("/auth/mfa/setup", headers=_bearer(token)).json()["secret"]
    code = pyotp.TOTP(secret).now()
    assert (
        client.post("/auth/mfa/enable", json={"code": code}, headers=_bearer(token)).status_code
        == 200
    )
    r = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": code})
    assert r.status_code == 401


def test_codes_far_outside_the_window_are_refused():
    email = _account()
    secret, _ = _enrol(email)
    old = pyotp.TOTP(secret).at(time.time() - 300)
    r = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": old})
    assert r.status_code == 401


def test_five_wrong_codes_lock_it_even_for_the_right_code():
    email = _account()
    secret, _ = _enrol(email)
    token = _pending(email)
    for _ in range(mfa.MAX_FAILED):
        assert (
            client.post("/auth/login/mfa", json={"mfa_token": token, "code": "000000"}).status_code
            == 401
        )
    locked = client.post("/auth/login/mfa", json={"mfa_token": token, "code": _next_code(secret)})
    assert locked.status_code == 401
    # The lock ends by itself.
    with TestingSessionLocal() as db:
        row = db.query(AdminMfa).filter(AdminMfa.user_id == _row(email).user_id).one()
        row.locked_until = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    ok = client.post("/auth/login/mfa", json={"mfa_token": token, "code": _next_code(secret)})
    assert ok.status_code == 200


# ── The pending token is only good for the code step ──────────────────────────


def test_the_pending_token_is_not_an_access_token():
    email = _account()
    _enrol(email)
    assert client.get("/auth/me", headers=_bearer(_pending(email))).status_code == 401


def test_the_pending_token_is_not_a_refresh_token():
    email = _account()
    _enrol(email)
    client.cookies.clear()
    r = client.post("/auth/refresh", headers={**CSRF, "Cookie": f"{COOKIE}={_pending(email)}"})
    assert r.status_code == 401


def test_an_access_token_is_not_a_pending_token():
    email = _account()
    secret, _ = _enrol(email)
    access = _login(email).json().get("access_token", "")
    # Enrolled admins get no access token from step one; use a token from enrolment time.
    with TestingSessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        from app.core.security import new_access_token

        access = new_access_token(user)
    r = client.post("/auth/login/mfa", json={"mfa_token": access, "code": _next_code(secret)})
    assert r.status_code == 401


def test_the_pending_token_dies_when_the_password_changes():
    email = _account()
    secret, _ = _enrol(email)
    token = _pending(email)
    with TestingSessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        user.token_version += 1
        db.commit()
    r = client.post("/auth/login/mfa", json={"mfa_token": token, "code": _next_code(secret)})
    assert r.status_code == 401


def test_an_expired_pending_token_is_refused():
    import jwt as pyjwt

    from app.core.security import ALGORITHM, SECRET_KEY

    email = _account()
    secret, _ = _enrol(email)
    claims = pyjwt.decode(_pending(email), SECRET_KEY, algorithms=[ALGORITHM])
    claims["exp"] = datetime.now(timezone.utc) - timedelta(seconds=1)
    expired = pyjwt.encode(claims, SECRET_KEY, algorithm=ALGORITHM)
    r = client.post("/auth/login/mfa", json={"mfa_token": expired, "code": _next_code(secret)})
    assert r.status_code == 401


def test_a_suspended_admin_cannot_finish_the_code_step():
    email = _account()
    secret, _ = _enrol(email)
    token = _pending(email)
    with TestingSessionLocal() as db:
        db.query(User).filter(User.email == email).one().is_suspended = True
        db.commit()
    r = client.post("/auth/login/mfa", json={"mfa_token": token, "code": _next_code(secret)})
    assert r.status_code == 401


# ── Recovery codes ────────────────────────────────────────────────────────────


def test_a_recovery_code_signs_in_once():
    email = _account()
    _, codes = _enrol(email)
    first = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": codes[3]})
    assert first.status_code == 200
    again = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": codes[3]})
    assert again.status_code == 401
    other = client.post("/auth/login/mfa", json={"mfa_token": _pending(email), "code": codes[4]})
    assert other.status_code == 200


def test_recovery_codes_are_stored_only_as_hashes():
    email = _account()
    _, codes = _enrol(email)
    with TestingSessionLocal() as db:
        stored = [r.code_hash for r in db.query(AdminRecoveryCode)]
    raw = [c.replace("-", "") for c in codes]
    assert all(h.startswith("$argon2") for h in stored)
    assert not any(r in h for h in stored for r in raw)


def test_a_recovery_code_of_another_admin_does_not_work():
    first, second = _account(), _account()
    _, codes = _enrol(first)
    _enrol(second)
    r = client.post("/auth/login/mfa", json={"mfa_token": _pending(second), "code": codes[0]})
    assert r.status_code == 401


# ── The secret ────────────────────────────────────────────────────────────────


def test_the_secret_is_never_stored_in_plain_text():
    email = _account()
    secret, _ = _enrol(email)
    stored = _row(email).secret_encrypted
    assert secret not in stored
    assert mfa._decrypt(stored) == secret


def test_a_secret_that_cannot_be_decrypted_refuses_everything_rather_than_letting_anyone_in():
    email = _account()
    secret, _ = _enrol(email)
    with TestingSessionLocal() as db:
        row = db.query(AdminMfa).filter(AdminMfa.user_id == _row(email).user_id).one()
        row.secret_encrypted = "not-a-valid-token"
        db.commit()
    r = client.post(
        "/auth/login/mfa", json={"mfa_token": _pending(email), "code": _next_code(secret)}
    )
    assert r.status_code == 401


def test_the_secret_and_codes_never_appear_in_the_user_payload():
    email = _account()
    _enrol(email)
    token = client.post(
        "/auth/login/mfa",
        json={"mfa_token": _pending(email), "code": _next_code(_secret_of(email))},
    ).json()["access_token"]
    text = client.get("/auth/me", headers=_bearer(token)).text
    assert "secret" not in text and "recovery" not in text


def _secret_of(email: str) -> str:
    return mfa._decrypt(_row(email).secret_encrypted)


# ── Switching it off, and getting back in ─────────────────────────────────────


def test_disabling_needs_the_password_and_a_code():
    email = _account()
    secret, _ = _enrol(email)
    token = client.post(
        "/auth/login/mfa", json={"mfa_token": _pending(email), "code": _next_code(secret)}
    ).json()["access_token"]
    wrong_pw = client.post(
        "/auth/mfa/disable",
        json={"password": "nope-nope-nope", "code": _next_code(secret)},
        headers=_bearer(token),
    )
    assert wrong_pw.status_code == 400
    wrong_code = client.post(
        "/auth/mfa/disable",
        json={"password": PASSWORD, "code": "000000"},
        headers=_bearer(token),
    )
    assert wrong_code.status_code == 400
    assert client.get("/auth/mfa", headers=_bearer(token)).json()["enabled"] is True


def test_disabling_with_a_recovery_code_returns_to_password_only():
    email = _account()
    _, codes = _enrol(email)
    token = client.post(
        "/auth/login/mfa", json={"mfa_token": _pending(email), "code": codes[0]}
    ).json()["access_token"]
    r = client.post(
        "/auth/mfa/disable",
        json={"password": PASSWORD, "code": codes[1]},
        headers=_bearer(token),
    )
    assert r.status_code == 204
    assert "access_token" in _login(email).json()
    assert _row_count(email) == (0, 0)


def test_the_recovery_script_logic_removes_everything_for_one_admin_only():
    first, second = _account(), _account()
    _enrol(first)
    _enrol(second)
    with TestingSessionLocal() as db:
        user = db.query(User).filter(User.email == first).one()
        mfa.reset(db, user.id)
    assert "access_token" in _login(first).json()
    assert _login(second).json()["mfa_required"] is True


def test_enrolling_again_replaces_the_secret_and_switches_it_off_until_proved():
    email = _account()
    old_secret, _ = _enrol(email)
    with TestingSessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        new_secret, _uri = mfa.begin_setup(db, user)
    assert new_secret != old_secret
    assert _row(email).enabled is False
    assert "access_token" in _login(email).json()


def test_the_admin_account_check_at_startup_never_touches_it():
    import os

    email = _account()
    _enrol(email)
    os.environ["ADMIN_EMAIL"] = email
    os.environ["ADMIN_PASSWORD"] = "Another-Password-1!"  # allow-secret
    before = _row(email).secret_encrypted
    with TestingSessionLocal() as db:
        ensure_admin_user(db)
    assert _row(email).secret_encrypted == before
    assert _row(email).enabled is True


def test_deleting_the_admin_removes_the_secret_and_codes():
    email = _account()
    _enrol(email)
    with TestingSessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        uid = user.id
        mfa.reset(db, uid)
        db.delete(user)
        db.commit()
        assert db.query(AdminMfa).filter(AdminMfa.user_id == uid).count() == 0
        assert db.query(AdminRecoveryCode).filter(AdminRecoveryCode.user_id == uid).count() == 0
