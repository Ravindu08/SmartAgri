"""In-memory caches for predictions and weather."""
import hashlib
import json


# ── Prediction cache ──────────────────────────────────────────────────────────
_prediction_cache: dict = {}
MAX_CACHE_SIZE = 500


def _cache_key(data: dict) -> str:
    return hashlib.md5(json.dumps(data, sort_keys=True).encode()).hexdigest()


def _get_cached(key: str):
    return _prediction_cache.get(key)


def _set_cached(key: str, value):
    if len(_prediction_cache) >= MAX_CACHE_SIZE:
        del _prediction_cache[next(iter(_prediction_cache))]
    _prediction_cache[key] = value


# Raw Open-Meteo responses, keyed by the request URLs. Weather does not change
# minute to minute, and without this every page view made two upstream calls.
WEATHER_CACHE_SECONDS = 600
_weather_cache: dict = {}   # (forecast_url, archive_url) -> (fetched_at, forecast_raw, archive_raw)
