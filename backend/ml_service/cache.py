"""Prediction and weather caches: in Redis when REDIS_URL is set, else in this process.

Redis is optional and never required for an answer: a failure falls back to the
in-memory cache and Redis is left alone for a short while. Every key expires, so
the shared Redis (volatile-lru) can drop cache entries but never queued jobs.
"""

import asyncio
import hashlib
import json
import logging
import os
import time
from pathlib import Path

import redis

logger = logging.getLogger("smartagri")

MAX_CACHE_SIZE = 500
PREDICTION_CACHE_SECONDS = 24 * 60 * 60
# Raw Open-Meteo responses. Weather does not change minute to minute, and without
# this every page view made two upstream calls.
WEATHER_CACHE_SECONDS = 600
_RETRY_AFTER_SECONDS = 30

# The in-memory caches: key -> (expires_at, JSON text).
_prediction_cache: dict = {}
_weather_cache: dict = {}

_client: redis.Redis | None = None
_client_url: str | None = None
_down_until = 0.0


def _build_fingerprint() -> str:
    """Changes when the service code or a model file does.

    Redis outlives a redeploy, so without this a new model would keep serving
    the old model's answers.
    """
    root = Path(__file__).resolve().parent.parent
    files = [*root.glob("ml_service/**/*.py"), *root.glob("ai_models/training/models/*")]
    stamp = "".join(
        f"{f.relative_to(root).as_posix()}:{f.stat().st_size}:{f.stat().st_mtime_ns};"
        for f in sorted(files)
    )
    return hashlib.sha256(stamp.encode()).hexdigest()[:12]


_PREFIX = f"smartagri:cache:{_build_fingerprint()}"


def _cache_key(data: dict) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def _redis() -> redis.Redis | None:
    global _client, _client_url
    url = os.getenv("REDIS_URL")
    if not url or time.monotonic() < _down_until:
        return None
    if url != _client_url:
        _client = redis.Redis.from_url(url, socket_connect_timeout=0.5, socket_timeout=0.5)
        _client_url = url
    return _client


def _redis_failed() -> None:
    global _down_until
    _down_until = time.monotonic() + _RETRY_AFTER_SECONDS
    logger.warning("Redis cache unavailable; using memory", exc_info=True)


async def _get(kind: str, memory: dict, key: str) -> str | None:
    if client := _redis():
        try:
            # In a thread: the routes are async and must not block on the network.
            value = await asyncio.to_thread(client.get, f"{_PREFIX}:{kind}:{key}")
            return value.decode() if value is not None else None
        except redis.RedisError:
            _redis_failed()
    entry = memory.get(key)
    if entry is None or time.monotonic() >= entry[0]:
        return None
    return entry[1]


async def _set(kind: str, memory: dict, key: str, value: str, seconds: int) -> None:
    if client := _redis():
        try:
            await asyncio.to_thread(client.set, f"{_PREFIX}:{kind}:{key}", value, ex=seconds)
            return
        except redis.RedisError:
            _redis_failed()
    if key not in memory and len(memory) >= MAX_CACHE_SIZE:
        del memory[next(iter(memory))]
    memory[key] = (time.monotonic() + seconds, value)


async def get_prediction(key: str) -> str | None:
    return await _get("prediction", _prediction_cache, key)


async def set_prediction(key: str, value: str) -> None:
    await _set("prediction", _prediction_cache, key, value, PREDICTION_CACHE_SECONDS)


async def get_weather(key: str) -> str | None:
    return await _get("weather", _weather_cache, key)


async def set_weather(key: str, value: str) -> None:
    await _set("weather", _weather_cache, key, value, WEATHER_CACHE_SECONDS)


def cache_backend() -> str:
    return "redis" if os.getenv("REDIS_URL") else "memory"
