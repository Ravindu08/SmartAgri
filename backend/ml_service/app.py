"""SMARTAGRI ML Service — v5.3.0

Changes vs v5.2:
- Ensemble swapped to RF + XGBoost (was RF + ET + HGB×2)
- pandas removed from inference path — inputs built as numpy arrays
- XAI uses RF sub-estimator extracted from ensemble via named_estimators_
- scipy removed — temperature calibration uses golden-section search
- uvicorn[standard] extras dropped

Run as 'uvicorn ml_service.app:app' from the backend/ folder, never as 'uvicorn app:app'
from ml_service/: that would take the name of the backend's own app package.
This file only builds the app; the work is in predict/, guidance/, cultivation/ and weather/.
"""

import math
import os

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from ml_service import config  # noqa: F401  loads .env before anything else

# isort: split
from app.core.limiter import limiter
from app.core.metrics import expose_metrics
from app.core.observability import RequestLog
from app.db.database import NulCharacterError
from ml_service.auth import current_user_id  # noqa: F401  tests override it
from ml_service.cache import _prediction_cache, cache_backend
from ml_service.cultivation.routes import router as cultivation_router
from ml_service.guidance.routes import router as guidance_router
from ml_service.predict.constants import (
    _BOUNDS_SRC,
    NUMERIC_RANGES,
    VALID_AGRO_ZONES,
    VALID_IRRIGATION,
    VALID_SEASONS,
    VALID_SOIL_TYPES,
)
from ml_service.predict.model import _cal_T, crop_info_db, full_model, full_model_info
from ml_service.predict.routes import router as predict_router
from ml_service.weather.routes import router as weather_router

app = FastAPI(
    title="SMARTAGRI ML Service",
    description="Explainable crop recommendation for Sri Lanka",
    version="5.3.0",
)

_cors_origins = os.getenv(
    "SMARTAGRI_CORS_ORIGINS",
    "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:3000,"
    "http://localhost:4173,http://127.0.0.1:4173,http://127.0.0.1:5173,"
    "http://127.0.0.1:5174,http://127.0.0.1:5175",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _cors_origins],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.add_middleware(RequestLog)

# Per-address limits on the two tools guests can use (see predict/ and weather/).
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


def _json_safe(obj):
    """Replace NaN/Infinity with a string so a value can always be echoed back."""
    if isinstance(obj, float) and not math.isfinite(obj):
        return str(obj)
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    return obj


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Return 422 for invalid input even when the input itself cannot be encoded.

    JSON permits NaN and Infinity, so a client can send them. FastAPI's default
    handler echoes the offending value back in the error's `input` field, and
    encoding NaN then raises — turning a clean 422 rejection into a 500. Scrub
    the values so the rejection survives serialisation.
    """
    # _json_safe first (removes NaN, which json.dumps rejects), then
    # jsonable_encoder (turns the ctx ValueError object into plain data).
    return JSONResponse(
        status_code=422,
        content={"detail": jsonable_encoder(_json_safe(exc.errors()))},
    )


@app.exception_handler(NulCharacterError)
async def nul_character_handler(request: Request, exc: NulCharacterError):
    return JSONResponse(status_code=422, content={"detail": "Text cannot contain a NUL character"})


for _router in (predict_router, guidance_router, cultivation_router, weather_router):
    app.include_router(_router)
expose_metrics(app)


# ── Endpoints ─────────────────────────────────────────────────────────────────
@app.get("/health")
async def health():
    return {
        "status": "ok",
        "version": "5.3.0",
        "full_model": {
            "loaded": full_model is not None,
            "accuracy": full_model_info.get("accuracy") if full_model_info else None,
            "type": full_model_info.get("model_type") if full_model_info else None,
            "calibration_T": _cal_T,
            "bounds_src": _BOUNDS_SRC,
        },
        "crop_info_crops": len(crop_info_db),
        "cache_entries": len(_prediction_cache),  # in this process only
        "cache_backend": cache_backend(),
        "features": [
            "xai_per_prediction",
            "xai_direction",
            "xai_multilingual",
            "warnings_percentile",
            "training_range_bounds",
            "crop_specific_calendar",
            "caching",
            "logging",
            "temperature_scaling",
        ],
    }


@app.get("/meta")
async def meta():
    return {
        "soil_types": sorted(VALID_SOIL_TYPES),
        "agro_zones": sorted(VALID_AGRO_ZONES),
        "irrigations": sorted(VALID_IRRIGATION),
        "seasons": sorted(VALID_SEASONS),
        "crops": sorted(
            set(full_model_info["class_labels"]) if full_model_info else crop_info_db.keys()
        ),
        "districts": [
            "Ampara",
            "Anuradhapura",
            "Badulla",
            "Batticaloa",
            "Colombo",
            "Galle",
            "Gampaha",
            "Hambantota",
            "Jaffna",
            "Kalutara",
            "Kandy",
            "Kegalle",
            "Kilinochchi",
            "Kurunegala",
            "Mannar",
            "Matale",
            "Matara",
            "Monaragala",
            "Mullaitivu",
            "Nuwara Eliya",
            "Polonnaruwa",
            "Puttalam",
            "Ratnapura",
            "Trincomalee",
            "Vavuniya",
        ],
        # Served straight from the constant the validator uses, so a range can
        # never be tightened server-side while the form still accepts the old one.
        "numeric_ranges": {
            f: {
                "min": s["min"],
                "max": s["max"],
                "warn_min": s.get("warn_min"),
                "warn_max": s.get("warn_max"),
                "unit": s["unit"],
                "step": s["step"],
            }
            for f, s in NUMERIC_RANGES.items()
        },
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000, reload=False)
