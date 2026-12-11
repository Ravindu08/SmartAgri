"""
The admin Jobs page: when each scheduled job last ran, how it went, and when it
is due again.
"""

from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.celery_app import celery_app
from app.core.deps import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.farm import Farm
from app.models.job_run import JobRun
from app.models.user import User, UserRole
from app.services import alerts, jobs
from app.tasks import job_log, orders
from tests.db import TestingSessionLocal


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _isolated(monkeypatch):
    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _override_get_db
    monkeypatch.setattr(job_log, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(orders, "SessionLocal", TestingSessionLocal)
    with TestingSessionLocal() as db:
        db.query(JobRun).delete()
        db.commit()
    yield
    if previous is not None:
        app.dependency_overrides[get_db] = previous
    else:
        app.dependency_overrides.pop(get_db, None)


client = TestClient(app)


def _token(role: UserRole) -> dict:
    with TestingSessionLocal() as db:
        user = User(
            full_name="Jobs Tester",
            email=f"jobs-{role.name.lower()}-{datetime.now().timestamp()}@example.com",
            hashed_password="x",  # allow-secret
            role=role,
            is_verified=True,
        )
        db.add(user)
        db.commit()
        token = create_access_token({"sub": str(user.id), "ver": user.token_version})
        return {"Authorization": f"Bearer {token}"}


def _row(name: str) -> dict:
    with TestingSessionLocal() as db:
        found = jobs.overview(db)
    return next(j for j in found["jobs"] if j["name"] == name)


def test_a_job_the_worker_runs_is_recorded_with_its_counts():
    orders.expire_stale_orders.apply()
    row = _row("orders.expire_stale")
    assert row["status"] == "ok"
    assert row["counts"] == {"expired": 0}
    assert row["last_finished"] >= row["last_started"]


def test_a_failed_job_keeps_the_error_class_and_no_message(monkeypatch):
    def broken(db):
        raise ValueError("someone@example.com")

    monkeypatch.setattr(orders, "expire_stale_pending_orders", broken)
    orders.expire_stale_orders.apply()
    row = _row("orders.expire_stale")
    assert (row["status"], row["error"], row["counts"]) == ("failed", "ValueError", None)


def test_a_history_that_cannot_be_written_does_not_stop_the_job(monkeypatch):
    def broken():
        raise RuntimeError("database away")

    monkeypatch.setattr(job_log, "SessionLocal", broken)
    assert orders.expire_stale_orders.apply().get() == {"expired": 0}


def test_the_email_task_is_not_recorded():
    job_log._record(jobs.record_start, "email.send")
    with TestingSessionLocal() as db:
        assert db.query(JobRun).count() == 0


def test_the_next_run_follows_the_timetable_on_sri_lankas_clock():
    # Thursday 10 December 2026, 06:00 in Sri Lanka.
    now = datetime(2026, 12, 10, 0, 30, tzinfo=timezone.utc)
    due = {name: jobs.next_run(s, now) for name, s in jobs.schedules().items()}
    shown = {name: at.strftime("%a %d %H:%M") for name, at in due.items()}
    assert shown == {
        "orders.expire_stale": "Thu 10 06:05",
        "accounts.cleanup": "Fri 11 02:30",
        "alerts.weather": "Fri 11 05:30",
        "alerts.storm": "Thu 10 06:20",
        "alerts.expiring_orders": "Thu 10 06:15",
        "alerts.task_reminders": "Thu 10 18:00",
        "alerts.trader_digest": "Mon 14 07:00",
    }
    assert all(at.utcoffset() == timedelta(hours=5, minutes=30) for at in due.values())


def test_a_quiet_worker_and_an_unfinished_job_are_said_so():
    now = datetime.now(timezone.utc)
    with TestingSessionLocal() as db:
        assert jobs.overview(db)["worker_running"] is False
        jobs.record_start(db, "alerts.expiring_orders")
        assert jobs.overview(db)["worker_running"] is True
        later = jobs.overview(db, now + timedelta(hours=1))
    assert later["worker_running"] is False
    statuses = {j["name"]: j["status"] for j in later["jobs"]}
    assert statuses["alerts.expiring_orders"] == "unfinished"
    assert statuses["alerts.weather"] == "never"


def test_only_an_admin_may_look():
    assert client.get("/api/admin/jobs").status_code == 401
    assert client.get("/api/admin/jobs", headers=_token(UserRole.LAND_OWNER)).status_code == 403
    response = client.get("/api/admin/jobs", headers=_token(UserRole.ADMIN))
    assert response.status_code == 200
    names = {j["name"] for j in response.json()["jobs"]}
    assert names == {e["task"] for e in celery_app.conf.beat_schedule.values()}


def test_a_weather_job_with_no_forecast_at_all_fails(monkeypatch):
    with TestingSessionLocal() as db:
        owner = User(
            full_name="Farm Owner",
            email="jobs-farm@example.com",
            hashed_password="x",  # allow-secret
            role=UserRole.LAND_OWNER,
            is_verified=True,
        )
        db.add(owner)
        db.flush()
        db.add(
            Farm(
                farm_name="One",
                location="x",
                district="Kandy",
                farm_size=1,
                soil_type="Loam",
                season="Maha",
                owner_id=owner.id,
            )
        )
        db.commit()

        def down(district):
            raise httpx.ConnectError("down")

        monkeypatch.setattr(alerts, "fetch_daily", down)
        with pytest.raises(alerts.NoWeatherError):
            alerts.send_daily_weather_alerts(db)
