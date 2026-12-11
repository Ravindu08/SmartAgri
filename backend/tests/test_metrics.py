"""/metrics exists only when switched on, and names routes, never what was in them."""

from datetime import datetime, timedelta, timezone

from fastapi import FastAPI
from fastapi.testclient import TestClient
from prometheus_client import CollectorRegistry, generate_latest

from app.core.metrics import expose_metrics
from app.models.job_run import JobRun
from app.services import job_metrics


def _app():
    app = FastAPI()

    @app.get("/things/{thing_id}")
    def thing(thing_id: str):
        return {}

    return app


def test_off_by_default(monkeypatch):
    monkeypatch.delenv("SMARTAGRI_METRICS", raising=False)
    app = _app()
    assert expose_metrics(app, CollectorRegistry()) is False
    assert TestClient(app).get("/metrics").status_code == 404


def test_counts_by_route_template_only(monkeypatch):
    monkeypatch.setenv("SMARTAGRI_METRICS", "true")
    app = _app()
    assert expose_metrics(app, CollectorRegistry()) is True
    client = TestClient(app)
    client.get("/things/private-value")
    client.get("/no-such-page/private-value")
    text = client.get("/metrics").text
    assert 'handler="/things/{thing_id}"' in text
    assert "private-value" not in text
    assert "/metrics" not in app.openapi()["paths"]


def test_job_runs_become_gauges(monkeypatch):
    started = datetime(2026, 12, 10, 5, 30, tzinfo=timezone.utc)
    run = JobRun(
        job="alerts.weather",
        started_at=started,
        finished_at=started + timedelta(seconds=7),
        ok=True,
    )

    class Session:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def scalars(self, _query):
            return type("Rows", (), {"all": lambda self: [run]})()

    monkeypatch.setattr(job_metrics, "SessionLocal", Session)
    monkeypatch.delenv("REDIS_URL", raising=False)
    registry = CollectorRegistry()
    registry.register(job_metrics.JobCollector())
    text = generate_latest(registry).decode()
    assert 'smartagri_job_duration_seconds{job="alerts.weather"} 7.0' in text
    assert 'smartagri_job_succeeded{job="alerts.weather"} 1.0' in text


def test_a_dead_database_does_not_break_metrics(monkeypatch):
    def refuse():
        raise RuntimeError("down")

    monkeypatch.setattr(job_metrics, "SessionLocal", refuse)
    monkeypatch.delenv("REDIS_URL", raising=False)
    registry = CollectorRegistry()
    registry.register(job_metrics.JobCollector())
    assert b"smartagri_job" not in generate_latest(registry)
