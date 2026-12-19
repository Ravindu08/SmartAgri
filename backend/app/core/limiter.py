import os

import jwt
from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.security import ALGORITHM, SECRET_KEY


def user_or_ip(request: Request) -> str:
    """Count a signed-in caller by account, so one user cannot spend the budget of
    others behind the same address; anyone else (or a bad token) by address."""
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        try:
            payload = jwt.decode(header[7:], SECRET_KEY, algorithms=[ALGORITHM])
            if payload.get("type") == "access" and payload.get("sub"):
                return f"user:{payload['sub']}"
        except jwt.InvalidTokenError:
            pass
    return get_remote_address(request)


def build_limiter(redis_url: str | None) -> Limiter:
    """Counts in Redis, so a restart does not reset them. Without REDIS_URL, or
    while Redis is down, counts in memory: the limits never switch off."""
    if not redis_url:
        return Limiter(key_func=get_remote_address)
    return Limiter(
        key_func=get_remote_address,
        storage_uri=redis_url,
        storage_options={"socket_connect_timeout": 0.5, "socket_timeout": 0.5},
        key_prefix="smartagri",
        in_memory_fallback_enabled=True,
    )


limiter = build_limiter(os.getenv("REDIS_URL"))

# Browser tests sign in from hundreds of fresh contexts. They raise the sign-in
# limits through this variable; a production server refuses to start with it set.
_MULTIPLIER = int(os.getenv("SMARTAGRI_RATE_LIMIT_MULTIPLIER", "1"))
if _MULTIPLIER > 1 and os.getenv("SMARTAGRI_ENV", "").lower() == "production":
    raise RuntimeError("SMARTAGRI_RATE_LIMIT_MULTIPLIER must not be set in production.")


def scaled(limit: str) -> str:
    """'10/minute' -> '10/minute', or '1000/minute' when the test multiplier is set."""
    count, _, period = limit.partition("/")
    return f"{int(count) * max(_MULTIPLIER, 1)}/{period}"
