"""
Audit phase 2 (H4, M12): e-mail codes and reset tokens are stored as SHA-256 and
compared in constant time, a code dies after 5 wrong guesses, and an account is
locked for 15 minutes after 10 wrong passwords.

Codes and tokens are collected from the (patched) mail functions, the way the
user gets them, never typed in as literals.
"""

import hashlib
import re
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password
from app.main import app
from app.models.user import User, UserRole
from tests.db import TestingSessionLocal

PASSWORD = "Password123!"
WRONG = f"{PASSWORD}-nope"
NEW_PASSWORD = "FreshPassword456!"

MAX_CODE_TRIES = 5
MAX_PASSWORD_TRIES = 10


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _isolated_app():
    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _override_get_db
    limiter.enabled = False
    yield
    limiter.enabled = True
    if previous is not None:
        app.dependency_overrides[get_db] = previous


client = TestClient(app, raise_server_exceptions=False)
_seq = 0


@pytest.fixture
def mail(monkeypatch):
    """E-mail switched on; what each mail would have carried, newest last."""
    sent = {"verify": [], "reset": [], "change": []}
    monkeypatch.setenv("EMAIL_ENABLED", "true")
    monkeypatch.setattr(
        "app.api.auth.send_verification_email",
        lambda to, name, code, lang: sent["verify"].append((to, code)),
    )
    monkeypatch.setattr(
        "app.api.auth.send_password_reset_email",
        lambda to, name, token, lang: sent["reset"].append((to, token)),
    )
    monkeypatch.setattr(
        "app.api.auth.send_email_change_email",
        lambda to, name, code, lang: sent["change"].append((to, code)),
    )
    return sent


def _sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _new_user(verified=True) -> str:
    global _seq
    _seq += 1
    email = f"codes-{_seq}@phase2-smartagri.com"
    db = TestingSessionLocal()
    db.add(
        User(
            full_name=f"User {_seq}",
            email=email,
            hashed_password=hash_password(PASSWORD),
            role=UserRole.TRADER,
            roles=[UserRole.TRADER.value],
            is_verified=verified,
        )
    )
    db.commit()
    db.close()
    return email


def _row(email: str) -> User:
    db = TestingSessionLocal()
    try:
        user = db.query(User).filter(User.email == email).one()
        db.expunge(user)
        return user
    finally:
        db.close()


def _set(email: str, **values) -> None:
    db = TestingSessionLocal()
    db.query(User).filter(User.email == email).update(values)
    db.commit()
    db.close()


def _login(email, password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def _verify(email, code):
    return client.post("/auth/verify-email", json={"email": email, "code": code})


def _register(mail, role="Trader"):
    global _seq
    _seq += 1
    email = f"reg-{_seq}@phase2-smartagri.com"
    r = client.post(
        "/auth/register",
        json={"full_name": "New Person", "email": email, "password": PASSWORD, "roles": [role]},
    )
    assert r.status_code in (200, 201), r.text
    return email


def _wrong_code(code: str) -> str:
    return f"{(int(code) + 1) % 1000000:06d}"


# ── H4: e-mail verification code ─────────────────────────────────────────────


def test_registration_mails_the_plain_six_digit_code_and_stores_only_its_hash(mail):
    email = _register(mail)
    [(to, code)] = mail["verify"]
    assert to == email and re.fullmatch(r"\d{6}", code), code
    stored = _row(email).email_verification_token
    assert stored != code
    assert stored == _sha(code)
    assert _verify(email, code).status_code == 200


def test_the_stored_hash_cannot_be_used_as_the_code(mail):
    email = _register(mail)
    stored = _row(email).email_verification_token
    assert _verify(email, stored).status_code == 400
    assert _row(email).is_verified is False


def test_a_resent_code_is_also_stored_as_a_hash(mail):
    email = _new_user(verified=False)
    r = client.post("/auth/resend-verification", params={"email": email})
    assert r.status_code == 200
    [(_, code)] = mail["verify"]
    assert _row(email).email_verification_token == _sha(code)
    assert _verify(email, code).status_code == 200


def test_a_code_dies_after_five_wrong_guesses_even_if_the_next_one_is_right(mail):
    email = _register(mail)
    [(_, code)] = mail["verify"]
    for _ in range(MAX_CODE_TRIES):
        assert _verify(email, _wrong_code(code)).status_code == 400
    assert _verify(email, code).status_code == 400
    row = _row(email)
    assert row.is_verified is False
    assert row.email_verification_token is None


def test_four_wrong_guesses_do_not_stop_the_right_code(mail):
    email = _register(mail)
    [(_, code)] = mail["verify"]
    for _ in range(MAX_CODE_TRIES - 1):
        assert _verify(email, _wrong_code(code)).status_code == 400
    assert _verify(email, code).status_code == 200


def test_a_new_code_starts_a_fresh_count(mail):
    email = _register(mail)
    [(_, first)] = mail["verify"]
    for _ in range(MAX_CODE_TRIES):
        _verify(email, _wrong_code(first))
    client.post("/auth/resend-verification", params={"email": email})
    code = mail["verify"][-1][1]
    for _ in range(MAX_CODE_TRIES - 1):
        assert _verify(email, _wrong_code(code)).status_code == 400
    assert _verify(email, code).status_code == 200


def test_guesses_are_counted_per_account(mail):
    a, b = _register(mail), _register(mail)
    code_a, code_b = mail["verify"][0][1], mail["verify"][1][1]
    for _ in range(MAX_CODE_TRIES):
        _verify(a, _wrong_code(code_a))
    assert _verify(a, code_a).status_code == 400
    assert _verify(b, code_b).status_code == 200


def test_a_code_is_used_once(mail):
    email = _register(mail)
    [(_, code)] = mail["verify"]
    assert _verify(email, code).status_code == 200
    assert _verify(email, code).status_code == 400


def test_the_hashes_are_compared_in_constant_time(mail, monkeypatch):
    import hmac

    calls = []
    real = hmac.compare_digest
    monkeypatch.setattr(hmac, "compare_digest", lambda a, b: calls.append(1) or real(a, b))
    email = _register(mail)
    [(_, code)] = mail["verify"]
    _verify(email, code)
    assert calls, "the code was compared without hmac.compare_digest"


# ── H4: password-reset token ─────────────────────────────────────────────────


def _forgot(mail, email):
    r = client.post("/auth/forgot-password", json={"email": email})
    assert r.status_code == 200
    return mail["reset"][-1][1]


def _reset(token, password=NEW_PASSWORD):
    return client.post("/auth/reset-password", json={"token": token, "new_password": password})


def test_the_reset_token_is_mailed_plain_and_stored_as_a_hash(mail):
    email = _new_user()
    token = _forgot(mail, email)
    stored = _row(email).reset_token
    assert stored != token
    assert stored == _sha(token)
    assert _reset(token).status_code == 200
    assert _login(email, NEW_PASSWORD).status_code == 200


def test_the_stored_reset_hash_is_not_a_working_token(mail):
    email = _new_user()
    _forgot(mail, email)
    assert _reset(_row(email).reset_token).status_code == 400
    assert _login(email).status_code == 200  # the password did not change


def test_a_reset_token_works_once(mail):
    email = _new_user()
    token = _forgot(mail, email)
    assert _reset(token).status_code == 200
    assert _reset(token, f"{NEW_PASSWORD}x").status_code == 400
    assert _row(email).reset_token is None


def test_an_expired_reset_token_is_refused(mail):
    email = _new_user()
    token = _forgot(mail, email)
    _set(email, reset_token_expires=datetime.now(timezone.utc) - timedelta(minutes=1))
    assert _reset(token).status_code == 400
    assert _login(email).status_code == 200


def test_the_reset_token_is_compared_in_constant_time(mail, monkeypatch):
    import hmac

    calls = []
    real = hmac.compare_digest
    monkeypatch.setattr(hmac, "compare_digest", lambda a, b: calls.append(1) or real(a, b))
    email = _new_user()
    token = _forgot(mail, email)
    _reset(token)
    assert calls, "the token was compared without hmac.compare_digest"


# ── H4: the code sent for an e-mail change ───────────────────────────────────


def _session(email):
    r = _login(email)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _start_change(mail, headers, new):
    r = client.put("/auth/me", headers=headers, json={"email": new, "current_password": PASSWORD})
    assert r.status_code == 200, r.text
    return mail["change"][-1][1]


def _confirm(headers, code):
    return client.post("/auth/me/email/confirm", headers=headers, json={"code": code})


def test_an_email_change_code_is_stored_as_a_hash(mail):
    email = _new_user()
    headers = _session(email)
    code = _start_change(mail, headers, "moved-a@phase2-smartagri.com")
    assert _row(email).email_verification_token == _sha(code)
    assert _confirm(headers, code).status_code == 200


def test_an_email_change_code_dies_after_five_wrong_guesses(mail):
    email = _new_user()
    headers = _session(email)
    code = _start_change(mail, headers, "moved-b@phase2-smartagri.com")
    for _ in range(MAX_CODE_TRIES):
        assert _confirm(headers, _wrong_code(code)).status_code == 400
    assert _confirm(headers, code).status_code == 400
    assert _row(email).email == email


# ── M12: sign-in lock ────────────────────────────────────────────────────────


def _wrong_answer():
    r = _login("nobody-here@phase2-smartagri.com", WRONG)
    assert r.status_code == 401
    return r.json()


def test_an_account_locks_after_ten_wrong_passwords_and_says_the_same_thing():
    email = _new_user()
    for _ in range(MAX_PASSWORD_TRIES):
        assert _login(email, WRONG).status_code == 401
    locked = _login(email, PASSWORD)  # right password, but the account is locked
    assert locked.status_code == 401
    assert locked.json() == _wrong_answer()


def test_nine_wrong_passwords_do_not_lock_and_a_good_sign_in_clears_the_count():
    email = _new_user()
    for _ in range(MAX_PASSWORD_TRIES - 1):
        _login(email, WRONG)
    assert _login(email).status_code == 200
    for _ in range(MAX_PASSWORD_TRIES - 1):
        _login(email, WRONG)
    assert _login(email).status_code == 200


def test_the_lock_ends_by_itself():
    email = _new_user()
    for _ in range(MAX_PASSWORD_TRIES):
        _login(email, WRONG)
    assert _login(email).status_code == 401
    _set(email, login_locked_until=datetime.now(timezone.utc) - timedelta(seconds=1))
    assert _login(email).status_code == 200


def test_the_lock_is_short_and_guesses_during_it_do_not_extend_it():
    email = _new_user()
    for _ in range(MAX_PASSWORD_TRIES):
        _login(email, WRONG)
    until = _row(email).login_locked_until
    assert until is not None
    until = until if until.tzinfo else until.replace(tzinfo=timezone.utc)
    assert timedelta(minutes=14) < until - datetime.now(timezone.utc) <= timedelta(minutes=15)
    for _ in range(3):
        _login(email, WRONG)
    after = _row(email).login_locked_until
    after = after if after.tzinfo else after.replace(tzinfo=timezone.utc)
    assert after == until


def test_one_locked_account_does_not_lock_another():
    a, b = _new_user(), _new_user()
    for _ in range(MAX_PASSWORD_TRIES):
        _login(a, WRONG)
    assert _login(b).status_code == 200


def test_a_password_reset_unlocks_the_account(mail):
    email = _new_user()
    for _ in range(MAX_PASSWORD_TRIES):
        _login(email, WRONG)
    token = _forgot(mail, email)
    assert _reset(token).status_code == 200
    assert _login(email, NEW_PASSWORD).status_code == 200


def test_a_wrong_password_for_an_unknown_address_still_gets_the_same_answer():
    r = _login("ghost@phase2-smartagri.com", WRONG)
    assert r.status_code == 401
    assert r.json() == _wrong_answer()
