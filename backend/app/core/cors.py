import os
from urllib.parse import urlsplit

_DEFAULT = (
    "http://localhost:4173,http://localhost:5173,http://localhost:5174,http://localhost:5175,"
    "http://127.0.0.1:4173,http://127.0.0.1:5173,http://127.0.0.1:5174,http://127.0.0.1:5175"
)


def cors_origins() -> list[str]:
    raw = os.getenv("SMARTAGRI_CORS_ORIGINS", _DEFAULT)
    return [o.strip() for o in raw.split(",") if o.strip()]


def origin_allowed(origin: str, host: str | None) -> bool:
    """One of ours: on the CORS list, or the address the request was sent to.

    The live site and its API share one address (nginx), so its own address is
    allowed even when no CORS list names it: nginx passes the Host header on.
    """
    return origin in cors_origins() or urlsplit(origin).netloc == host
