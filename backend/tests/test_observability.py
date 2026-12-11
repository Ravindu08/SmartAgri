"""Logs and error reports carry a request ID and no private values."""

import json
import logging

import pytest
import sentry_sdk
from fastapi.testclient import TestClient
from sentry_sdk.transport import Transport

from app.core import observability
from app.main import app

client = TestClient(app)

PRIVATE = (
    "farmer@example.com",
    "0771234567",
    "+94 77 123 4567",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl",
    "token=s3cr3t-reset-token",
    "Key (phone_number)=(0719999999) already exists",
    "Failing row contains (4, Kamal Perera, secret note).",
)
LEAKS = ("farmer@", "0771234567", "123 4567", "eyJ", "s3cr3t", "0719999999", "Kamal", "secret")


def _record(message, name="app.test", exc_info=None):
    return logging.LogRecord(name, logging.WARNING, __file__, 1, message, (), exc_info)


@pytest.mark.parametrize("as_json", [True, False])
def test_log_lines_hold_no_private_values(as_json):
    line = observability.LogFormatter(as_json).format(_record(" | ".join(PRIVATE)))
    assert [leak for leak in LEAKS if leak in line] == []


def test_a_traceback_is_scrubbed_too():
    try:
        raise ValueError("no such user farmer@example.com")
    except ValueError as error:
        record = _record("failed", exc_info=(type(error), error, error.__traceback__))
    entry = json.loads(observability.LogFormatter(True).format(record))
    assert "ValueError: no such user [email]" in entry["exception"]


def test_ordinary_numbers_and_ids_are_left_alone():
    line = "job 12 took 1500ms at 2026-12-10 05:30:00, id 3f9a2c7d1b8e4f60, price 125000.50"
    assert observability.scrub(line) == line


def test_what_a_task_prints_is_kept_whole():
    record = _record("code for farmer@example.com", name="celery.redirected")
    assert "farmer@example.com" in observability.LogFormatter(True).format(record)


def test_the_request_id_from_nginx_is_used_and_returned(caplog):
    caplog.set_level(logging.INFO, logger="smartagri.access")
    response = client.get("/?token=s3cr3t", headers={"X-Request-ID": "a1b2c3d4e5f6a7b8"})
    assert response.headers["x-request-id"] == "a1b2c3d4e5f6a7b8"
    [line] = [r.getMessage() for r in caplog.records if r.name == "smartagri.access"]
    assert line.startswith("GET / 200 ") and "s3cr3t" not in line


def test_a_made_up_request_id_is_replaced():
    response = client.get("/", headers={"X-Request-ID": "x y [forged]"})
    assert len(response.headers["x-request-id"]) == 32


def test_the_request_id_reaches_logs_written_inside_the_request():
    seen = []

    class Capture(logging.Handler):
        def emit(self, record):
            seen.append(observability.request_id_var.get())

    handler = Capture()
    logging.getLogger("app.routers.csp").addHandler(handler)
    try:
        client.post(
            "/api/csp-report",
            content=b'{"csp-report":{"effective-directive":"img-src"}}',
            headers={"X-Request-ID": "inside-request-1"},
        )
    finally:
        logging.getLogger("app.routers.csp").removeHandler(handler)
    assert seen == ["inside-request-1"]


def test_without_a_dsn_nothing_is_set_up(monkeypatch):
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    monkeypatch.setattr(sentry_sdk, "init", lambda **_: pytest.fail("error tracking started"))
    assert observability.init_error_tracking("backend") is False


class _Kept(Transport):
    def __init__(self):
        super().__init__()
        self.envelopes = []

    def capture_envelope(self, envelope):
        self.envelopes.append(envelope)


def test_a_real_report_carries_no_private_values(monkeypatch):
    """Through the SDK itself, so a new default that adds data would show up here."""
    transport = _Kept()
    real_init = sentry_sdk.init
    monkeypatch.setenv("SENTRY_DSN", "https://publickey@o1.ingest.sentry.io/1")
    monkeypatch.setenv("SMARTAGRI_RELEASE", "abc1234")
    monkeypatch.setattr(sentry_sdk, "init", lambda **kw: real_init(transport=transport, **kw))
    try:
        assert observability.init_error_tracking("backend") is True
        password = "hunter2-local-variable"  # noqa: F841 — must not be sent
        sentry_sdk.add_breadcrumb(message="breadcrumb for farmer@example.com")
        sentry_sdk.set_user({"email": "farmer@example.com"})
        sentry_sdk.set_extra("celery-job", {"args": ["reset-link-code"]})
        try:
            raise RuntimeError("could not mail farmer@example.com")
        except RuntimeError:
            sentry_sdk.capture_exception()
        sentry_sdk.flush()
    finally:
        real_init(dsn="")  # empty, not absent: SENTRY_DSN is still set here
    [event] = [e.get_event() for e in transport.envelopes if e.get_event()]
    # The source lines around each frame are this file's own code, not data.
    for value in event["exception"]["values"]:
        for frame in value["stacktrace"]["frames"]:
            for key in ("pre_context", "context_line", "post_context"):
                frame.pop(key, None)
    sent = json.dumps(event)
    assert "could not mail [email]" in sent
    assert "abc1234" in sent
    for leak in ("farmer@", "hunter2", "reset-link-code"):
        assert leak not in sent, leak


def test_a_report_keeps_the_path_but_no_headers_body_or_query():
    event = observability.scrub_event(
        {
            "request": {
                "method": "POST",
                "url": "https://example.com/auth/login?token=abc",
                "headers": {"Authorization": "Bearer x"},
                "cookies": {"smartagri_rt": "x"},
                "data": {"password": "x"},
                "query_string": "token=abc",
            }
        }
    )
    assert event["request"] == {"method": "POST", "url": "https://example.com/auth/login"}
