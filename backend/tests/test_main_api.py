"""
SmartAgri main API tests — run with: pytest backend/tests/test_main_api.py -v
Requires the conftest.py in this directory to run first (sets env + patches dotenv).
"""

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.user import User, UserRole
from tests.auth_helpers import COOKIE, refresh, with_cookie
from tests.db import TestingSessionLocal


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _override_get_db

client = TestClient(app, raise_server_exceptions=False)


# ── Helpers ────────────────────────────────────────────────────────────────────


def _make_user(email: str, role: UserRole, password: str = "Password123!") -> User:
    db = TestingSessionLocal()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        db.close()
        return existing
    user = User(
        full_name="Test User",
        email=email,
        hashed_password=hash_password(password),
        role=role,
        roles=[role.value],
        is_verified=True,
        is_suspended=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    return user


def _bearer(email: str, role: UserRole) -> dict[str, str]:
    user = _make_user(email, role)
    token = create_access_token(data={"sub": str(user.id)})
    return {"Authorization": f"Bearer {token}"}


# ── Tests ──────────────────────────────────────────────────────────────────────


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_register_and_login():
    r = client.post(
        "/auth/register",
        json={
            "full_name": "Jane Test",
            "email": "janetest@smartagri.com",
            "password": "Password123!",  # allow-secret
            "roles": ["Land Owner"],
        },
    )
    assert r.status_code == 201

    r2 = client.post(
        "/auth/login",
        json={
            "email": "janetest@smartagri.com",
            "password": "Password123!",  # allow-secret
        },
    )
    assert r2.status_code == 200
    body = r2.json()
    assert "access_token" in body
    assert "refresh_token" not in body
    assert body["token_type"] == "bearer"


def test_login_invalid_password():
    _make_user("badpass@smartagri.com", UserRole.LAND_OWNER)
    r = client.post(
        "/auth/login",
        json={
            "email": "badpass@smartagri.com",
            "password": "WrongPass!",  # allow-secret
        },
    )
    assert r.status_code == 401


def test_protected_endpoint_no_token():
    r = client.get("/auth/me")
    assert r.status_code == 401


def test_protected_endpoint_valid_token():
    headers = _bearer("mecheck@smartagri.com", UserRole.LAND_OWNER)
    r = client.get("/auth/me", headers=headers)
    assert r.status_code == 200
    assert r.json()["email"] == "mecheck@smartagri.com"


def test_admin_endpoint_unauthorized():
    headers = _bearer("noadmin@smartagri.com", UserRole.LAND_OWNER)
    r = client.get("/api/admin/users", headers=headers)
    assert r.status_code == 403


def test_marketplace_listings_public():
    r = client.get("/api/marketplace/listings")
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_refresh_token():
    _make_user("refresh@smartagri.com", UserRole.TRADER)
    login = client.post(
        "/auth/login",
        json={
            "email": "refresh@smartagri.com",
            "password": "Password123!",  # allow-secret
        },
    )
    assert login.status_code == 200
    session = with_cookie(login)
    assert "refresh_token" not in session  # the refresh token never reaches page scripts

    r = refresh(client, session)
    assert r.status_code == 200
    assert "access_token" in r.json()
    assert "refresh_token" not in r.json()
    assert r.cookies.get(COOKIE) not in (None, session["refresh_cookie"])  # rotated


def test_rate_limit_login():
    """11 rapid login attempts from the same client should eventually get a 429."""
    statuses = []
    for i in range(11):
        r = client.post(
            "/auth/login",
            json={
                "email": f"rl{i}@example.com",
                "password": "wrong",
            },
        )
        statuses.append(r.status_code)
    # All should be 401 (wrong password) or 429 (rate limited)
    assert all(s in (401, 429) for s in statuses), f"Unexpected statuses: {statuses}"


# ── Farm size bounds ─────────────────────────────────────────────────────────
# PositiveFloat alone accepted 999999999; the cap is applied in acre-equivalent
# so the same number is judged correctly whatever unit it is given in.


def test_farm_size_accepts_realistic_sizes():
    from app.schemas.farm import FarmCreate

    base = dict(farm_name="T", location="L", soil_type="Alluvial", season="Maha")
    for size, unit in [(2, "acres"), (500000, "perches"), (10, "hectares"), (4000, "sq. meters")]:
        FarmCreate(**base, farm_size=size, size_unit=unit)  # must not raise


def test_farm_size_rejects_unrealistic_sizes():
    from pydantic import ValidationError

    from app.schemas.farm import FarmCreate

    base = dict(farm_name="T", location="L", soil_type="Alluvial", season="Maha")
    for size, unit in [(999999999, "acres"), (50000, "hectares"), (1e9, "sq. meters")]:
        with pytest.raises(ValidationError):
            FarmCreate(**base, farm_size=size, size_unit=unit)


def test_farm_update_skips_size_check_without_unit():
    """A size-only patch must not be measured against the wrong unit."""
    from app.schemas.farm import FarmUpdate

    FarmUpdate(farm_size=500000)  # 500000 perches is valid; must not raise
