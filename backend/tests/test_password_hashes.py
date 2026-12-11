"""
Password hashes written before and after the move from passlib to pwdlib, and
tokens signed before the move from python-jose to PyJWT.

The "old" values below were produced by passlib and python-jose themselves,
from throwaway passwords and a throwaway key.
"""

import jwt
import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password, needs_rehash, verify_password
from app.main import app
from app.models.user import User, UserRole
from tests.auth_helpers import refresh
from tests.db import TestingSessionLocal

OLD_PASSWORD = "Old-throwaway-pass-1"  # allow-secret
OLD_HASH = "$pbkdf2-sha256$29000$txbCWEup1fp/by2FUIqRUg$LzXqOHZICdvz4NqMzGVoAFnJj5xQDD8t3Pz7wBpJ/P0"
OLD_SINHALA_PASSWORD = "පැරණි-throwaway-2"  # allow-secret
OLD_SINHALA_HASH = (
    "$pbkdf2-sha256$29000$vhdCKOVcSwmhVOq91xrDmA$iDl0TCJvnunLQP1dys/cRJxVpnFj3FUQ8AZ6jIDtWQc"
)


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


def _add_user(email: str, hashed: str) -> None:
    with TestingSessionLocal() as db:
        db.add(
            User(
                full_name="Old Account",
                email=email,
                hashed_password=hashed,
                role=UserRole.TRADER,
                roles=[UserRole.TRADER.value],
                is_verified=True,
            )
        )
        db.commit()


def _stored_hash(email: str) -> str:
    with TestingSessionLocal() as db:
        return db.query(User).filter(User.email == email).one().hashed_password


def _login(email: str, password: str):
    return client.post("/auth/login", json={"email": email, "password": password})


def test_new_passwords_use_argon2():
    hashed = hash_password("A-new-throwaway-3")
    assert hashed.startswith("$argon2id$")
    assert verify_password("A-new-throwaway-3", hashed)
    assert not verify_password("A-new-throwaway-4", hashed)
    assert not needs_rehash(hashed)


@pytest.mark.parametrize(
    "password, hashed",
    [
        (OLD_PASSWORD, OLD_HASH),
        (OLD_SINHALA_PASSWORD, OLD_SINHALA_HASH),
    ],
)
def test_passlib_hashes_still_verify(password, hashed):
    assert verify_password(password, hashed)
    assert not verify_password(password + "x", hashed)
    assert needs_rehash(hashed)


@pytest.mark.parametrize(
    "hashed",
    [
        "",
        "not-a-hash",
        "$pbkdf2-sha256$",
        "$pbkdf2-sha256$abc$def$ghi",
        "$pbkdf2-sha256$29000$!!$!!",
    ],
)
def test_broken_hashes_are_refused_not_raised(hashed):
    assert not verify_password(OLD_PASSWORD, hashed)


def test_login_upgrades_an_old_hash_once():
    email = "old-hash@hashes-smartagri.com"
    _add_user(email, OLD_HASH)

    assert _login(email, "wrong-password").status_code == 401
    assert _stored_hash(email) == OLD_HASH  # a failed login changes nothing

    assert _login(email, OLD_PASSWORD).status_code == 200
    upgraded = _stored_hash(email)
    assert upgraded.startswith("$argon2id$")

    assert _login(email, OLD_PASSWORD).status_code == 200
    assert _stored_hash(email) == upgraded


def test_token_signed_by_python_jose_still_decodes():
    token = (
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
        "eyJzdWIiOiI3IiwidmVyIjowLCJ0eXBlIjoiYWNjZXNzIiwiZXhwIjo0MTAyNDQ0ODAwfQ."
        "b_pQed3Q_DDBdKwt8-NWdNZrS_ztwTOh-wy0PdRVsWQ"
    )
    payload = jwt.decode(token, "throwaway-signing-key-for-a-test-only!", algorithms=["HS256"])
    assert payload == {"sub": "7", "ver": 0, "type": "access", "exp": 4102444800}


def test_a_garbage_refresh_token_is_401():
    assert refresh(client, "not.a.token").status_code == 401
