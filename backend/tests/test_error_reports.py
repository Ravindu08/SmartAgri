"""Browser error reports are passed on only for our own Sentry project."""

import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import error_reports

DSN = "https://publickey@o1.ingest.de.sentry.io/42"
client = TestClient(app)


def _envelope(dsn=DSN, extra=b""):
    return json.dumps({"dsn": dsn}).encode() + b'\n{"type":"event"}\n{}\n' + extra


@pytest.fixture
def sent(monkeypatch):
    calls = []

    async def forward(url, body):
        calls.append((url, body))

    monkeypatch.setenv("SENTRY_BROWSER_DSN", DSN)
    monkeypatch.setattr(error_reports, "_forward", forward)
    return calls


def test_our_report_is_passed_on(sent):
    assert client.post("/api/error-report", content=_envelope()).status_code == 204
    assert sent == [
        ("https://o1.ingest.de.sentry.io/api/42/envelope/?sentry_key=publickey", _envelope())
    ]


@pytest.mark.parametrize(
    "body",
    [
        _envelope("https://other@o1.ingest.de.sentry.io/42"),
        _envelope("https://publickey@evil.example/42"),
        b"not json",
        b"[1]\n",
        b"",
    ],
)
def test_anything_else_is_refused(sent, body):
    assert client.post("/api/error-report", content=body).status_code == 400
    assert sent == []


def test_a_huge_report_is_refused(sent):
    body = _envelope(extra=b"x" * error_reports.MAX_REPORT_BYTES)
    assert client.post("/api/error-report", content=body).status_code == 413
    assert sent == []


def test_without_a_dsn_the_route_does_nothing(sent, monkeypatch):
    monkeypatch.delenv("SENTRY_BROWSER_DSN")
    assert client.post("/api/error-report", content=_envelope()).status_code == 404
    assert sent == []
