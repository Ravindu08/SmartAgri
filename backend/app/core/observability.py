"""Logs, request IDs and error tracking, shared by the backend, the ML service and the worker.

One rule runs through all of it: no codes, tokens, e-mail addresses, phone numbers,
messages or request bodies leave the process in a log line or an error report.

SMARTAGRI_LOG_FORMAT=json   one JSON object per line (Docker); plain text otherwise
SENTRY_DSN                  turns on error tracking; without it nothing is sent
SMARTAGRI_RELEASE           the git commit that is running, shown on each error
"""

import json
import logging
import os
import re
import time
import uuid
from contextvars import ContextVar
from datetime import datetime, timezone

import sentry_sdk

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
_SAFE_REQUEST_ID = re.compile(r"[A-Za-z0-9-]{8,64}")

access_logger = logging.getLogger("smartagri.access")

# Celery's name for what a task prints. In development that is the e-mail the app would
# have sent, code included, which is the point of printing it; a live server sends it.
_PRINTED_BY_A_TASK = "celery.redirected"

_PRIVATE = (
    # PostgreSQL quotes the clashing value, or the whole row, in its error text.
    (re.compile(r"\)=\([^\n]*?\)"), ")=([removed])"),
    (re.compile(r"(Failing row contains )\([^\n]*\)"), r"\1([removed])"),
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[email]"),
    (re.compile(r"eyJ[\w-]+\.[\w-]+\.[\w-]+"), "[token]"),
    (re.compile(r"((?:token|code|ticket|password)=)[^&\s\"']+", re.IGNORECASE), r"\1[removed]"),
    (re.compile(r"(?<![\w.])(?:\+94[ -]?|0)\d{2}[ -]?\d{3}[ -]?\d{4}(?![\w.])"), "[phone]"),
)


def scrub(text: str) -> str:
    for pattern, replacement in _PRIVATE:
        text = pattern.sub(replacement, text)
    return text


# ── Logs ─────────────────────────────────────────────────────────────────────
class LogFormatter(logging.Formatter):
    """Adds the request ID and removes private values, including from tracebacks."""

    def __init__(self, as_json: bool) -> None:
        super().__init__("%(asctime)s %(levelname)s [%(name)s] [%(request_id)s] %(message)s")
        self.as_json = as_json

    def format(self, record: logging.LogRecord) -> str:
        record.request_id = request_id_var.get()
        if not self.as_json:
            line = super().format(record)
            return line if record.name == _PRINTED_BY_A_TASK else scrub(line)
        message = record.getMessage()
        entry = {
            "time": datetime.fromtimestamp(record.created, timezone.utc).isoformat(
                timespec="milliseconds"
            ),
            "level": record.levelname,
            "logger": record.name,
            "request_id": record.request_id,
            "message": message if record.name == _PRINTED_BY_A_TASK else scrub(message),
        }
        if record.exc_info:
            entry["exception"] = scrub(self.formatException(record.exc_info))
        return json.dumps(entry, ensure_ascii=False)


def log_formatter() -> LogFormatter:
    return LogFormatter(os.getenv("SMARTAGRI_LOG_FORMAT", "").lower() == "json")


class _AppHandler(logging.StreamHandler):
    """Our own handler, so setting up twice does not print every line twice."""


def setup_logging() -> None:
    root = logging.getLogger()
    if not any(isinstance(h, _AppHandler) for h in root.handlers):
        handler = _AppHandler()
        handler.setFormatter(log_formatter())
        root.addHandler(handler)
    root.setLevel(logging.INFO)
    # httpx logs every outside address it calls, query string and all.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    for name in ("uvicorn", "uvicorn.error"):
        logger = logging.getLogger(name)
        logger.handlers = []
        logger.propagate = True
    # uvicorn's access line carries the query string; RequestLog writes ours.
    access = logging.getLogger("uvicorn.access")
    access.handlers = []
    access.propagate = False


class RequestLog:
    """One line per request, and one ID that nginx, this line and an error report share.

    Plain ASGI: a BaseHTTPMiddleware would not carry the ID into the endpoint.
    """

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        given = dict(scope.get("headers") or []).get(b"x-request-id", b"").decode("latin-1")
        request_id = given if _SAFE_REQUEST_ID.fullmatch(given) else uuid.uuid4().hex
        # Left set after an error, so the server's traceback line carries it too.
        token = request_id_var.set(request_id)
        sentry_sdk.set_tag("request_id", request_id)
        if scope["type"] == "websocket":
            await self.app(scope, receive, send)
            request_id_var.reset(token)
            return
        started = time.perf_counter()
        status = 500

        async def send_with_id(message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                message["headers"] = [
                    *message.get("headers", []),
                    (b"x-request-id", request_id.encode()),
                ]
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            # Health checks and metric scrapes arrive all day; only failures matter.
            if status >= 400 or scope["path"] not in ("/health", "/metrics"):
                access_logger.info(
                    "%s %s %s %.0fms",
                    scope["method"],
                    scope["path"],
                    status,
                    (time.perf_counter() - started) * 1000,
                )
        request_id_var.reset(token)


# ── Error tracking ───────────────────────────────────────────────────────────
def scrub_event(event: dict, hint: dict | None = None) -> dict:
    """Run on every error report before it is sent."""
    request = event.get("request")
    if request:
        # Headers, cookies, body and query string all go; the method and path stay.
        event["request"] = {
            "method": request.get("method"),
            "url": str(request.get("url") or "").split("?")[0].split("#")[0],
        }
    # "extra" holds a Celery job's arguments: codes and reset links.
    for key in ("user", "extra", "breadcrumbs"):
        event.pop(key, None)
    if isinstance(event.get("message"), str):
        event["message"] = scrub(event["message"])
    entry = event.get("logentry")
    if entry:
        entry.pop("params", None)
        for key in ("message", "formatted"):
            if isinstance(entry.get(key), str):
                entry[key] = scrub(entry[key])
    for group in ("exception", "threads"):
        for value in (event.get(group) or {}).get("values") or []:
            if isinstance(value.get("value"), str):
                value["value"] = scrub(value["value"])
            for frame in (value.get("stacktrace") or {}).get("frames") or []:
                frame.pop("vars", None)
    return event


def init_error_tracking(service: str) -> bool:
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        return False
    sentry_sdk.init(
        dsn=dsn,
        environment=os.getenv("SMARTAGRI_ENV") or "development",
        release=os.getenv("SMARTAGRI_RELEASE") or None,
        server_name=service,
        # The SDK collects most of these unless each one is switched off.
        # Local variables would hold passwords, codes and tokens.
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "graphql": {"document": False, "variables": False},
            "gen_ai": {"inputs": False, "outputs": False},
            "mcp": {"inputs": False, "outputs": False},
            "database_query_data": False,
            "queues": False,
            "stack_frame_variables": False,
        },
        max_request_body_size="never",
        max_breadcrumbs=0,
        before_send=scrub_event,
    )
    sentry_sdk.set_tag("service", service)
    return True
