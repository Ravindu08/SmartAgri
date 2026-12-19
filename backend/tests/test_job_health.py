"""A scheduler that has died is noticed: /health/jobs and the beat container's
healthcheck both fail when the hourly orders job has not started for two hours."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import main
from app.models.job_run import JobRun
from app.services import job_health
from tests.db import TestingSessionLocal

client = TestClient(main.app)
JOB = "orders.expire_stale"
NOW = datetime(2026, 12, 19, 12, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def _jobs_table(monkeypatch):
    monkeypatch.setattr(job_health, "SessionLocal", TestingSessionLocal)
    with TestingSessionLocal() as db:
        db.query(JobRun).delete()
        db.commit()
    yield
    with TestingSessionLocal() as db:
        db.query(JobRun).delete()
        db.commit()


def _ran(job: str, started: datetime) -> None:
    with TestingSessionLocal() as db:
        db.add(JobRun(job=job, started_at=started, finished_at=started, ok=True))
        db.commit()


def _fresh(now: datetime = NOW) -> bool:
    with TestingSessionLocal() as db:
        return job_health.is_fresh(db, now)


def test_a_run_within_two_hours_is_fresh():
    _ran(JOB, NOW - timedelta(minutes=119))
    assert _fresh()


def test_a_run_older_than_two_hours_is_stale():
    _ran(JOB, NOW - timedelta(hours=2, minutes=1))
    assert not _fresh()


def test_no_run_ever_is_stale():
    assert not _fresh()


def test_only_the_orders_job_counts():
    # The 15-minute alert job running does not prove the hourly one is alive,
    # and a quiet night for the daily jobs is normal.
    _ran("alerts.expiring_orders", NOW - timedelta(minutes=1))
    assert not _fresh()


def test_a_failed_run_still_proves_the_scheduler_is_alive():
    with TestingSessionLocal() as db:
        db.add(JobRun(job=JOB, started_at=NOW - timedelta(minutes=5), ok=False, error="X"))
        db.commit()
    assert _fresh()


def test_a_time_without_a_zone_is_read_as_utc():
    # SQLite hands datetimes back naive.
    _ran(JOB, (NOW - timedelta(minutes=30)).replace(tzinfo=None))
    assert _fresh()


def test_the_endpoint_is_200_while_the_job_runs():
    _ran(JOB, datetime.now(timezone.utc) - timedelta(minutes=10))
    response = client.get("/health/jobs")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_the_endpoint_is_503_when_the_job_has_stopped():
    _ran(JOB, datetime.now(timezone.utc) - timedelta(hours=3))
    response = client.get("/health/jobs")
    assert response.status_code == 503
    assert response.json() == {"status": "stale"}


def test_the_endpoint_is_503_without_the_database_and_says_nothing_about_it(monkeypatch):
    def refuse():
        raise RuntimeError("password=hunter2 host=db")

    monkeypatch.setattr(job_health, "SessionLocal", refuse)
    response = client.get("/health/jobs")
    assert response.status_code == 503
    assert "hunter2" not in response.text


def test_the_command_exits_0_when_fresh_and_1_when_stale(capsys):
    assert job_health.main() == 1
    _ran(JOB, datetime.now(timezone.utc) - timedelta(minutes=10))
    assert job_health.main() == 0
    assert "stale" in capsys.readouterr().out


def test_the_beat_healthcheck_module_loads_without_secret_key():
    """The beat container, like the worker, is not given SECRET_KEY in CI."""
    import os
    import subprocess
    import sys
    from pathlib import Path

    env = {k: v for k, v in os.environ.items() if k not in ("SECRET_KEY", "REDIS_URL")}
    env["DATABASE_URL"] = "sqlite:///:memory:"
    code = (
        "import dotenv; dotenv.load_dotenv = lambda *a, **k: None\nimport app.services.job_health"
    )
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr[-2000:]
