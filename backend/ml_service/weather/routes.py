"""GET /weather."""

import asyncio
import json
import logging
from datetime import date as _date
from datetime import timedelta as _timedelta
from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException, Request

from app.core.limiter import limiter, scaled
from ml_service.cache import _cache_key, set_weather
from ml_service.cache import get_weather as get_cached_weather
from ml_service.weather.advice import _agricultural_advice
from ml_service.weather.data import DISTRICT_COORDS, DISTRICT_SEASON_RAINFALL, _wmo_label
from ml_service.weather.season import _season_date_range

logger = logging.getLogger("smartagri")

router = APIRouter()


@router.get("/weather")
@limiter.limit(scaled("30/minute"))
async def get_weather(
    request: Request, district: str, season: Optional[str] = None, lang: str = "en"
):
    if district not in DISTRICT_COORDS:
        raise HTTPException(
            400, f"Unknown district '{district}'. Valid districts: {sorted(DISTRICT_COORDS)}"
        )
    if season is not None and season not in {"Maha", "Yala", "Year-round"}:
        raise HTTPException(400, f"Invalid season '{season}'. Must be Maha, Yala, or Year-round.")

    lat, lon = DISTRICT_COORDS[district]
    tz = "Asia/Colombo"

    # ── Build Open-Meteo URLs ─────────────────────────────────────────────────
    forecast_url = (
        f"https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        f"&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation,weather_code"
        f"&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,"
        f"precipitation_probability_max,weather_code,wind_speed_10m_max,"
        f"relative_humidity_2m_max"
        f"&forecast_days=7&timezone={tz}"
    )

    season_name, hist_start, hist_end = _season_date_range(season)
    archive_url = (
        f"https://archive-api.open-meteo.com/v1/archive"
        f"?latitude={lat}&longitude={lon}"
        f"&start_date={hist_start}&end_date={hist_end}"
        f"&daily=precipitation_sum,temperature_2m_mean,relative_humidity_2m_mean"
        f"&timezone={tz}"
    )

    cache_key = _cache_key({"forecast": forecast_url, "archive": archive_url})
    cached = await get_cached_weather(cache_key)
    try:
        if cached:
            forecast_raw, archive_raw = json.loads(cached)
        else:
            async with httpx.AsyncClient(
                timeout=25.0, headers={"User-Agent": "SmartAgri/1.0"}
            ) as client:
                forecast_resp, archive_resp = await asyncio.gather(
                    client.get(forecast_url),
                    client.get(archive_url),
                )
            forecast_resp.raise_for_status()
            archive_resp.raise_for_status()
            forecast_raw = forecast_resp.json()
            archive_raw = archive_resp.json()
            await set_weather(cache_key, json.dumps([forecast_raw, archive_raw]))
    except httpx.HTTPStatusError as e:
        logger.error("Open-Meteo HTTP error: %s", e.response.text)
        raise HTTPException(502, f"Weather API error: {e.response.status_code}") from e
    except Exception as e:
        logger.error("Weather fetch failed: %s %r", type(e).__name__, e)
        raise HTTPException(503, f"Could not reach weather service: {type(e).__name__}: {e}") from e

    # ── Parse current conditions ──────────────────────────────────────────────
    cur = forecast_raw.get("current", {})
    temp = float(cur.get("temperature_2m", 0))
    humidity = float(cur.get("relative_humidity_2m", 0))
    wind_kph = float(cur.get("wind_speed_10m", 0))
    rain_now = float(cur.get("precipitation", 0))
    wcode = int(cur.get("weather_code", 0))
    cond_label, cond_icon = _wmo_label(wcode, lang)

    # ── Parse 7-day forecast ──────────────────────────────────────────────────
    daily = forecast_raw.get("daily", {})
    dates = daily.get("time", [])
    rain_tomorrow = 0.0
    precip_prob_tomorrow = 0.0
    if len(dates) > 1:
        rain_tomorrow = float((daily.get("precipitation_sum") or [0, 0])[1] or 0)
        precip_prob_tomorrow = float((daily.get("precipitation_probability_max") or [0, 0])[1] or 0)

    forecast = []
    for i, d in enumerate(dates[:7]):
        dc = int((daily.get("weather_code") or [])[i] or 0)
        dl, di = _wmo_label(dc, lang)
        forecast.append(
            {
                "date": d,
                "max_temp": float((daily.get("temperature_2m_max") or [])[i] or temp),
                "min_temp": float((daily.get("temperature_2m_min") or [])[i] or temp),
                "rain_mm": round(float((daily.get("precipitation_sum") or [])[i] or 0), 1),
                "precip_prob": float((daily.get("precipitation_probability_max") or [])[i] or 0),
                "humidity": float((daily.get("relative_humidity_2m_max") or [])[i] or humidity),
                "wind_kph": float((daily.get("wind_speed_10m_max") or [])[i] or wind_kph),
                "condition": dl,
                "icon": di,
            }
        )

    # ── Actual season-to-date stats from archive ─────────────────────────────
    arch_daily = archive_raw.get("daily", {})
    precip_list = arch_daily.get("precipitation_sum") or []
    season_actual_mm = round(sum(v for v in precip_list if v is not None), 1)

    temp_list = [v for v in (arch_daily.get("temperature_2m_mean") or []) if v is not None]
    hum_list = [v for v in (arch_daily.get("relative_humidity_2m_mean") or []) if v is not None]
    season_avg_temp = round(sum(temp_list) / len(temp_list), 1) if temp_list else None
    season_avg_humidity = round(sum(hum_list) / len(hum_list), 1) if hum_list else None

    # Seasonal lookup (climatological expected totals — fallback / reference)
    seasonal_lookup = DISTRICT_SEASON_RAINFALL.get(district, {})
    # While the season is still running, the total so far is only part of it:
    # four days into Maha it is a few dozen mm, not a season's rain. The crop
    # model was trained on whole-season totals, so callers need to know which
    # of the two numbers they are holding.
    season_in_progress = hist_end >= (_date.today() - _timedelta(days=1)).isoformat()
    season_expected_mm = seasonal_lookup.get(season_name)

    rain_today_total = float((daily.get("precipitation_sum") or [0])[0] or 0)
    advice = _agricultural_advice(
        temp,
        humidity,
        wind_kph,
        rain_now,
        rain_tomorrow,
        wcode,
        precip_prob_tomorrow,
        rain_today_total,
        lang,
    )

    return {
        "district": district,
        "latitude": lat,
        "longitude": lon,
        "current": {
            "temperature": temp,
            "humidity": humidity,
            "wind_kph": wind_kph,
            "rainfall_mm": rain_now,
            "condition": cond_label,
            "condition_icon": cond_icon,
            "weather_code": wcode,
        },
        "forecast": forecast,
        "advice": advice,
        # Actual season-to-date stats from Open-Meteo archive
        "season_name": season_name,
        "season_start": hist_start,
        "season_actual_mm": season_actual_mm,
        "season_in_progress": season_in_progress,
        "season_expected_mm": season_expected_mm,
        "season_avg_temp": season_avg_temp,
        "season_avg_humidity": season_avg_humidity,
        # Climatological seasonal averages per season (lookup table fallback)
        "seasonal_rainfall": seasonal_lookup,
        "source": "Open-Meteo (open-meteo.com)",
    }
