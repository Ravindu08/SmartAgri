"""Passes the browser's error reports on to Sentry.

The page posts to its own site, so the content security policy stays 'self' and Sentry
sees this server's address, not the visitor's. Anyone can post here, so only reports for
our own project are forwarded, the size is capped, requests are rate limited, and none of
the visitor's headers go along.

SENTRY_BROWSER_DSN   the same DSN the frontend was built with; without it nothing is sent
"""

import json
import logging
import os
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response

from app.core.limiter import limiter, scaled

logger = logging.getLogger(__name__)

MAX_REPORT_BYTES = 100 * 1024

router = APIRouter()


def _ingest_url(dsn: str) -> str | None:
    """https://key@host/123 -> https://host/api/123/envelope/?sentry_key=key"""
    parts = urlsplit(dsn)
    project = parts.path.strip("/")
    if parts.scheme != "https" or not (parts.hostname and parts.username and project.isdigit()):
        return None
    return f"https://{parts.hostname}/api/{project}/envelope/?sentry_key={parts.username}"


async def _forward(url: str, body: bytes) -> None:
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.post(
                url, content=body, headers={"Content-Type": "application/x-sentry-envelope"}
            )
        if response.status_code >= 400:
            logger.warning("Sentry refused a browser report: %s", response.status_code)
    except httpx.HTTPError as exc:
        logger.warning("Browser report not passed on: %s", type(exc).__name__)


@router.post("/api/error-report", status_code=204, include_in_schema=False)
@limiter.limit(scaled("20/minute"))
async def error_report(request: Request, background: BackgroundTasks) -> Response:
    dsn = os.getenv("SENTRY_BROWSER_DSN", "").strip()
    url = _ingest_url(dsn)
    if url is None:
        raise HTTPException(status_code=404, detail="Not Found")
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_REPORT_BYTES:
            raise HTTPException(status_code=413, detail="Report too large")
    try:
        header = json.loads(bytes(body).split(b"\n", 1)[0])
    except (ValueError, RecursionError):
        header = None
    if not isinstance(header, dict) or header.get("dsn") != dsn:
        raise HTTPException(status_code=400, detail="Not a report for this site")
    background.add_task(_forward, url, bytes(body))
    return Response(status_code=204)
