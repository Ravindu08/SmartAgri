"""
Caches and rate limits live in Redis when REDIS_URL is set, and in memory when it
is not or Redis is down. The Redis tests need TEST_REDIS_URL (CI sets it).
"""

import asyncio
import os
import uuid

import pytest
import redis
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.core.limiter import build_limiter
from ml_service import cache

TEST_REDIS_URL = os.getenv("TEST_REDIS_URL")
DEAD_REDIS_URL = "redis://127.0.0.1:1/0"
needs_redis = pytest.mark.skipif(not TEST_REDIS_URL, reason="set TEST_REDIS_URL")


@pytest.fixture(autouse=True)
def _clean_cache(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    monkeypatch.setattr(cache, "_down_until", 0.0)
    cache._prediction_cache.clear()
    cache._weather_cache.clear()


def _app(limiter, path: str | None = None) -> TestClient:
    """One endpoint limited to 2 a minute; a new path unless one is given."""
    path = path or f"/{uuid.uuid4().hex}"
    app = FastAPI()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    @app.get(path)
    @limiter.limit("2/minute")
    def hit(request: Request):
        return {}

    app.state.path = path
    return TestClient(app)


def _statuses(client: TestClient, times: int) -> list[int]:
    return [client.get(client.app.state.path).status_code for _ in range(times)]


def test_memory_cache_expires_and_is_bounded(monkeypatch):
    monkeypatch.setattr(cache, "MAX_CACHE_SIZE", 2)
    for key in "abc":
        asyncio.run(cache.set_prediction(key, key))
    assert [asyncio.run(cache.get_prediction(k)) for k in "abc"] == [None, "b", "c"]
    monkeypatch.setattr(cache.time, "monotonic", lambda: 10**9)
    assert asyncio.run(cache.get_prediction("c")) is None


def test_cache_falls_back_to_memory_when_redis_is_down(monkeypatch):
    monkeypatch.setenv("REDIS_URL", DEAD_REDIS_URL)
    asyncio.run(cache.set_weather("k", "v"))
    assert asyncio.run(cache.get_weather("k")) == "v"
    assert cache._weather_cache  # kept here, not lost


def test_limits_still_apply_when_redis_is_down():
    assert _statuses(_app(build_limiter(DEAD_REDIS_URL)), 3) == [200, 200, 429]


@needs_redis
def test_cached_values_are_in_redis_and_expire(monkeypatch):
    monkeypatch.setenv("REDIS_URL", TEST_REDIS_URL)
    key = uuid.uuid4().hex
    asyncio.run(cache.set_weather(key, "v"))
    assert asyncio.run(cache.get_weather(key)) == "v"
    assert not cache._weather_cache
    name = f"{cache._PREFIX}:weather:{key}"
    assert 0 < redis.Redis.from_url(TEST_REDIS_URL).ttl(name) <= cache.WEATHER_CACHE_SECONDS


@needs_redis
def test_a_restarted_server_keeps_the_rate_limit_count():
    first = _app(build_limiter(TEST_REDIS_URL))
    assert _statuses(first, 2) == [200, 200]
    restarted = _app(build_limiter(TEST_REDIS_URL), first.app.state.path)
    assert _statuses(restarted, 1) == [429]
