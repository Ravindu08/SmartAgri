"""An admin signs in with the password alone: there is no second step (ADR 0007)."""

from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.security import hash_password
from app.main import app
from app.models.user import User, UserRole
from tests.db import TestingSessionLocal


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _override_get_db
client = TestClient(app, raise_server_exceptions=False)


def test_admin_login_returns_a_session_straight_away():
    password = "Password123!"  # allow-secret
    with TestingSessionLocal() as db:
        db.add(
            User(
                full_name="One Step Admin",
                email="one-step@smartagri-test.com",
                hashed_password=hash_password(password),
                role=UserRole.ADMIN,
                roles=[UserRole.ADMIN.value],
                is_verified=True,
            )
        )
        db.commit()
    response = client.post(
        "/auth/login", json={"email": "one-step@smartagri-test.com", "password": password}
    )
    assert response.status_code == 200
    assert response.json()["access_token"]
    assert "mfa_required" not in response.json()
    assert client.get("/auth/mfa").status_code == 404
