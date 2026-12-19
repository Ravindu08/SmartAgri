"""
Accounts created by a CSV import share one password, so each must choose its
own before it can use the app.
"""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password, hash_secret
from app.main import app
from app.models.user import User, UserRole
from tests.auth_helpers import refresh, with_cookie
from tests.db import TestingSessionLocal

SHARED = "Shared-Import-1!"
OWN = "My-Own-Pass-2!"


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


def _h(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _add_user(email: str, role: UserRole, **fields) -> None:
    if fields.get("reset_token"):
        # Reset tokens are stored hashed; the test passes the token as mailed.
        fields["reset_token"] = hash_secret(fields["reset_token"])
    db = TestingSessionLocal()
    db.add(
        User(
            full_name="Existing Person",
            email=email,
            hashed_password=hash_password(SHARED),
            role=role,
            roles=[role.value],
            is_verified=True,
            **fields,
        )
    )
    db.commit()
    db.close()


def _user(email: str) -> User:
    db = TestingSessionLocal()
    user = db.query(User).filter(User.email == email).one()
    db.close()
    return user


def _login(email: str, password: str = SHARED) -> dict:
    r = client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return with_cookie(r)


@pytest.fixture(scope="module")
def admin_email(_fresh_database):
    _add_user("admin@imports-smartagri.com", UserRole.ADMIN)
    return "admin@imports-smartagri.com"


@pytest.fixture
def admin(admin_email) -> dict:
    return _h(_login(admin_email)["access_token"])


def _import_user(admin: dict, email: str) -> None:
    r = client.post(
        "/api/admin/users/bulk",
        headers=admin,
        json={
            "users": [{"full_name": "Imported Person", "email": email}],
            "default_password": SHARED,
            "role": "Land Owner",
        },
    )
    assert r.status_code == 201 and r.json()["created"] == 1, r.text


def test_imported_user_is_held_until_the_password_is_changed(admin):
    email = "first@imports-smartagri.com"
    _import_user(admin, email)

    session = _login(email)
    assert session["redirect_to"] == "/change-password"
    assert session["user"]["must_change_password"] is True
    token = session["access_token"]

    for method, path in [
        ("GET", "/api/farms"),
        ("GET", "/api/notifications"),
        ("DELETE", "/auth/me"),
    ]:
        r = client.request(method, path, headers=_h(token))
        assert (r.status_code, r.json()["detail"]) == (403, "PASSWORD_CHANGE_REQUIRED"), path
    r = client.put("/auth/me", headers=_h(token), json={"full_name": "New Name"})
    assert r.status_code == 403
    assert client.get("/auth/me", headers=_h(token)).status_code == 200
    # Refreshing still works, so an expired access token cannot lock them out.
    assert refresh(client, session).status_code == 200

    # The shared password cannot be "changed" to itself.
    r = client.put(
        "/auth/me/password",
        headers=_h(token),
        json={"current_password": SHARED, "new_password": SHARED},
    )
    assert r.status_code == 400

    r = client.put(
        "/auth/me/password",
        headers=_h(token),
        json={"current_password": SHARED, "new_password": OWN},
    )
    assert r.status_code == 200, r.text
    assert r.json()["must_change_password"] is False
    assert client.get("/api/farms", headers=_h(r.json()["access_token"])).status_code == 200
    assert client.get("/api/farms", headers=_h(token)).status_code == 401
    assert _login(email, OWN)["redirect_to"] == "/landowner/dashboard"


def test_farm_import_flags_only_the_accounts_it_creates(admin):
    existing = "already@imports-smartagri.com"
    _add_user(existing, UserRole.LAND_OWNER)
    row = {
        "farm_name": "North Field",
        "farmer_name": "New Farmer",
        "district": "Kandy",
        "soil_type": "Alluvial",
        "size": 2,
        "size_unit": "acres",
        "irrigation_type": "Rainfed",
    }
    r = client.post(
        "/api/admin/farms/bulk",
        headers=admin,
        json={
            "farms": [{**row, "email": "new@imports-smartagri.com"}, {**row, "email": existing}],
            "default_password": SHARED,
        },
    )
    assert r.status_code == 201 and r.json()["created_farms"] == 2, r.text
    assert _user("new@imports-smartagri.com").must_change_password is True
    assert _user(existing).must_change_password is False


def test_reset_link_also_clears_the_flag(admin):
    email = "reset@imports-smartagri.com"
    _add_user(
        email,
        UserRole.TRADER,
        must_change_password=True,
        reset_token="reset-me",  # allow-secret
        reset_token_expires=datetime.now(timezone.utc) + timedelta(hours=1),
    )

    r = client.post(
        "/auth/reset-password",
        json={"token": "reset-me", "new_password": SHARED},  # allow-secret
    )
    assert r.status_code == 400
    assert _user(email).must_change_password is True

    r = client.post(
        "/auth/reset-password",
        json={"token": "reset-me", "new_password": OWN},  # allow-secret
    )
    assert r.status_code == 200, r.text
    assert _login(email, OWN)["user"]["must_change_password"] is False


def test_suspension_is_reported_before_the_password_rule(admin):
    email = "suspended@imports-smartagri.com"
    _add_user(email, UserRole.TRADER, must_change_password=True)
    token = _login(email)["access_token"]
    db = TestingSessionLocal()
    db.query(User).filter(User.email == email).update({"is_suspended": True})
    db.commit()
    db.close()
    r = client.get("/api/notifications", headers=_h(token))
    assert (r.status_code, r.json()["detail"]) == (403, "Account has been suspended")


def test_ml_service_refuses_the_flagged_account_too(admin):
    import ml_service.app as ml

    email = "ml@imports-smartagri.com"
    _add_user(email, UserRole.LAND_OWNER, must_change_password=True)
    token = _login(email)["access_token"]
    path = f"/cultivation/{_user(email).id}"
    # conftest.py replaces the ML sign-in with a fixed id; this test needs the real one.
    saved = dict(ml.app.dependency_overrides)
    ml.app.dependency_overrides.clear()
    ml.app.dependency_overrides[get_db] = _override_get_db
    try:
        r = TestClient(ml.app).get(path, headers=_h(token))
    finally:
        ml.app.dependency_overrides.clear()
        ml.app.dependency_overrides.update(saved)
    assert (r.status_code, r.json()["detail"]) == (403, "PASSWORD_CHANGE_REQUIRED")
