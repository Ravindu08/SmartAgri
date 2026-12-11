"""/health says whether the app can reach its database, so an outage is visible."""

import threading
import time

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app import main
from app.db import database

client = TestClient(main.app)


def test_health_is_ok_when_the_database_answers():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_is_503_without_the_database_and_says_nothing_about_it(monkeypatch):
    def refuse():
        raise OperationalError("SELECT 1", {}, Exception("password=hunter2 host=db"))

    monkeypatch.setattr(database.engine, "connect", refuse)
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}


def test_health_gives_up_on_a_database_that_hangs(monkeypatch):
    release = threading.Event()
    monkeypatch.setattr(main, "HEALTH_TIMEOUT_SECONDS", 0.2)
    monkeypatch.setattr(main, "ping", release.wait)
    try:
        started = time.monotonic()
        assert client.get("/health").status_code == 503
        assert time.monotonic() - started < 5
    finally:
        release.set()
