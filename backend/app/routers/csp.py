"""Where browsers send Content-Security-Policy violations. Log only: nothing is stored.

Anyone can post here, so the body is capped, requests are rate limited, and only the
broken rule, the blocked origin and the page path are logged. A page's query string
can hold a password-reset token, so it never reaches the log.
"""

import json
import logging
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request, Response

from app.core.limiter import limiter, scaled

logger = logging.getLogger(__name__)

MAX_REPORT_BYTES = 16 * 1024
MAX_REPORTS_PER_REQUEST = 10

router = APIRouter()


def _text(value: object) -> str:
    """One short printable line, so a made-up report cannot forge log lines."""
    if not isinstance(value, str):
        return "-"
    return "".join(c for c in value if c.isprintable())[:200] or "-"


def _origin(url: object) -> str:
    """'https://host' for an address; 'inline', 'eval', 'data' and the like unchanged."""
    if not isinstance(url, str):
        return "-"
    try:
        parts = urlsplit(url)
        if parts.scheme and parts.hostname:
            return _text(f"{parts.scheme}://{parts.hostname}")
    except ValueError:
        return "-"
    return _text(url.split(":", 1)[0])


def _path(url: object) -> str:
    if not isinstance(url, str):
        return "-"
    try:
        return _text(urlsplit(url).path)
    except ValueError:
        return "-"


def _violations(payload: object):
    """(rule, blocked address, page address) from either report format."""
    if isinstance(payload, dict):  # report-uri: {"csp-report": {...}}
        report = payload.get("csp-report")
        if isinstance(report, dict):
            yield (
                report.get("effective-directive") or report.get("violated-directive"),
                report.get("blocked-uri"),
                report.get("document-uri"),
            )
    elif isinstance(payload, list):  # report-to: [{"type": ..., "body": {...}}]
        for item in payload[:MAX_REPORTS_PER_REQUEST]:
            if isinstance(item, dict) and item.get("type") == "csp-violation":
                body = item.get("body")
                if isinstance(body, dict):
                    yield (
                        body.get("effectiveDirective"),
                        body.get("blockedURL"),
                        body.get("documentURL"),
                    )


@router.post("/api/csp-report", status_code=204, include_in_schema=False)
@limiter.limit(scaled("30/minute"))
async def csp_report(request: Request) -> Response:
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > MAX_REPORT_BYTES:
            raise HTTPException(status_code=413, detail="Report too large")
    try:
        payload = json.loads(bytes(raw))
    except (ValueError, RecursionError):
        return Response(status_code=204)
    for rule, blocked, page in _violations(payload):
        logger.warning(
            "CSP violation: rule=%s blocked=%s page=%s", _text(rule), _origin(blocked), _path(page)
        )
    return Response(status_code=204)
