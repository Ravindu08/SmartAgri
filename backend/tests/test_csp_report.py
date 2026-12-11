"""The log-only endpoint browsers send Content-Security-Policy violations to."""

import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.core.limiter import limiter
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_limits():
    limiter.reset()
    yield
    limiter.reset()


def _post(body: str, content_type: str = "application/csp-report"):
    return client.post("/api/csp-report", content=body, headers={"Content-Type": content_type})


def test_report_uri_format_is_logged_without_query_strings(caplog):
    report = {
        "csp-report": {
            "effective-directive": "script-src",
            "blocked-uri": "https://evil.test/x.js?secret=abc",
            "document-uri": "http://localhost/reset-password?token=SECRET-TOKEN",
        }
    }
    with caplog.at_level(logging.WARNING, logger="app.routers.csp"):
        assert _post(json.dumps(report)).status_code == 204
    assert "rule=script-src blocked=https://evil.test page=/reset-password" in caplog.text
    assert "SECRET-TOKEN" not in caplog.text
    assert "secret=abc" not in caplog.text


def test_reporting_api_format_is_logged(caplog):
    reports = [
        {
            "type": "csp-violation",
            "body": {
                "effectiveDirective": "style-src-attr",
                "blockedURL": "inline",
                "documentURL": "https://site.test/marketplace?q=1",
            },
        },
        {"type": "deprecation", "body": {}},
    ]
    with caplog.at_level(logging.WARNING, logger="app.routers.csp"):
        assert _post(json.dumps(reports), "application/reports+json").status_code == 204
    assert "rule=style-src-attr blocked=inline page=/marketplace" in caplog.text
    assert caplog.text.count("CSP violation") == 1


def test_a_made_up_value_cannot_add_a_log_line(caplog):
    report = {"csp-report": {"effective-directive": "a\nERROR forged", "blocked-uri": "eval"}}
    with caplog.at_level(logging.WARNING, logger="app.routers.csp"):
        assert _post(json.dumps(report)).status_code == 204
    assert "rule=aERROR forged blocked=eval" in caplog.text


@pytest.mark.parametrize("body", ["not json", "[1, 2]", '{"csp-report": 5}', '"x"', ""])
def test_nonsense_is_accepted_and_ignored(body, caplog):
    with caplog.at_level(logging.WARNING, logger="app.routers.csp"):
        assert _post(body).status_code == 204
    assert "CSP violation" not in caplog.text


def test_a_large_body_is_refused():
    assert _post("x" * (16 * 1024 + 1)).status_code == 413


def test_reports_are_rate_limited():
    codes = [_post("{}").status_code for _ in range(31)]
    assert codes[:30] == [204] * 30
    assert codes[30] == 429
