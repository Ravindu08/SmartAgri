"""An admin CSV export with nothing to list still names its columns."""

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password
from app.main import app
from app.models.activity import UserActivity
from app.models.user import User, UserRole
from app.routers import admin as admin_routes
from tests.db import TestingSessionLocal

PASSWORD = "Password123!"
EMAIL = "admin@exports-smartagri.com"

client = TestClient(app, raise_server_exceptions=False)


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(scope="module")
def headers():
    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _override_get_db
    limiter.enabled = False
    with TestingSessionLocal() as db:
        db.add(
            User(
                full_name="Export Admin",
                email=EMAIL,
                hashed_password=hash_password(PASSWORD),
                role=UserRole.ADMIN,
                roles=[UserRole.ADMIN.value],
                is_verified=True,
            )
        )
        db.commit()
    r = client.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert r.status_code == 200, r.text
    with TestingSessionLocal() as db:
        db.query(UserActivity).delete()  # signing in is itself an activity
        db.commit()
    yield {"Authorization": f"Bearer {r.json()['access_token']}"}
    limiter.enabled = True
    if previous is not None:
        app.dependency_overrides[get_db] = previous


@pytest.mark.parametrize(
    ("name", "columns"),
    [
        ("orders", admin_routes._ORDERS_COLUMNS),
        ("activity", admin_routes._ACTIVITY_COLUMNS),
        ("farms", admin_routes._FARMS_COLUMNS),
        ("harvest", admin_routes._HARVEST_COLUMNS),
    ],
)
def test_export_with_no_rows_is_just_the_header(headers, name, columns):
    r = client.get(f"/api/admin/export/{name}.csv", headers=headers)
    assert r.status_code == 200, r.text
    assert r.text.splitlines() == [",".join(columns)]


def test_users_export_header_matches_its_rows(headers):
    # Never empty: the admin asking for it is in it.
    r = client.get("/api/admin/export/users.csv", headers=headers)
    lines = r.text.splitlines()
    assert lines[0] == ",".join(admin_routes._USERS_COLUMNS)
    assert EMAIL in lines[1]
