"""Accepted values, numeric ranges and planting windows."""

import json
import logging

from ml_service.config import MODELS_DIR

logger = logging.getLogger("smartagri")

# ── Valid categorical values ──────────────────────────────────────────────────
VALID_SOIL_TYPES = {
    "Alluvial",
    "Alluvial Loam",
    "Bog and Half-Bog Soil",
    "Clay Loam",
    "Clay Soil",
    "Deep Loam",
    "Deep Sandy Loam",
    "Fertile Loam",
    "Humic Gley",
    "Immature Brown Loam",
    "Lateritic Loam",
    "Lateritic Soil",
    "Light Loam",
    "Light Sandy Loam",
    "Loam",
    "Loamy Sand",
    "Low-Humic Gley",
    "Mountain Regosol",
    "Non-Calcic Brown Earth",
    "Organic-Rich Loam",
    "Red Loam",
    "Red-Brown Earth",
    "Red-Yellow Latosol",
    "Red-Yellow Podzolic",
    "Reddish-Brown Earth",
    "Reddish-Brown Latosol",
    "Regosol",
    "Sandy Clay Loam",
    "Sandy Loam",
    "Sandy Regosol",
    "Sandy Soil",
    "Silt Loam",
    "Well Drained Loam",
    # Added with new crops (v5.3)
    "Marshy Soil",
}
VALID_AGRO_ZONES = {
    "Dry Zone",
    "Wet Zone",
    "Intermediate Zone",
    "Low Country Dry Zone",
    "Low Country Wet Zone",
    "Low Country Intermediate Zone",
    "Mid Country Wet Zone",
    "Mid Country Intermediate Zone",
    "Up Country Wet Zone",
    "Up Country Intermediate Zone",
    "Dry Coastal Zone",
    "Northern Dry Zone",
    "Eastern Dry Zone",
    "Mahaweli H Zone",
    "Dry Zone with Irrigation",
}
VALID_IRRIGATION = {"Rainfed", "Irrigated", "Supplemental"}
VALID_SEASONS = {"Maha", "Yala", "Year-round"}

FULL_CAT_FEATURES = ["Soil_Type", "Agro_Zone", "Irrigation", "Season"]
FULL_NUM_FEATURES = ["N", "P", "K", "Temperature", "Rainfall", "pH", "Humidity"]

# Single source of truth for the accepted range of every numeric feature.
# Consumed by FullModeRequest's validator AND served from /meta, so the
# frontend's inputs and the server's validation can never disagree.
#
# The bounds come from the TRAINING DATA, not from what is physically possible.
# A tree ensemble cannot extrapolate: a value past the edge of the training data
# falls into the same leaves as the nearest real data, so every tree agrees and
# the prediction returns a high confidence it has not earned. Refusing to answer
# outside the data is more honest than guessing confidently.
#
#   min/max           — accepted range (the observed min/max of the training set)
#   warn_min/warn_max — 1st-99th percentile; inside the data but thinly
#                       represented, so the prediction is flagged as less reliable
#   unit              — display unit sent to the client
#   suffix            — exactly how the unit reads inside a validation message
#   step              — input granularity the client should use
#
# Regenerate after retraining:
#   python ai_models/training/generate_feature_bounds.py
_DEFAULT_NUMERIC_RANGES = {
    "N": {
        "min": 10.0,
        "max": 226.0,
        "warn_min": 23.0,
        "warn_max": 193.0,
        "unit": "kg/ha",
        "suffix": " kg/ha",
        "step": 1,
    },
    "P": {
        "min": 12.0,
        "max": 151.0,
        "warn_min": 18.6,
        "warn_max": 133.0,
        "unit": "kg/ha",
        "suffix": " kg/ha",
        "step": 1,
    },
    "K": {
        "min": 22.0,
        "max": 217.0,
        "warn_min": 28.0,
        "warn_max": 176.0,
        "unit": "kg/ha",
        "suffix": " kg/ha",
        "step": 1,
    },
    "Temperature": {
        "min": 13.6,
        "max": 35.5,
        "warn_min": 16.2,
        "warn_max": 33.3,
        "unit": "C",
        "suffix": " C",
        "step": 0.1,
    },
    "Rainfall": {
        "min": 25.0,
        "max": 3663.0,
        "warn_min": 75.0,
        "warn_max": 2756.1,
        "unit": "mm",
        "suffix": " mm",
        "step": 1,
    },
    "pH": {
        "min": 4.9,
        "max": 8.2,
        "warn_min": 5.2,
        "warn_max": 7.7,
        "unit": "pH",
        "suffix": "",
        "step": 0.1,
    },
    "Humidity": {
        "min": 45.0,
        "max": 97.0,
        "warn_min": 50.0,
        "warn_max": 91.8,
        "unit": "%",
        "suffix": "%",
        "step": 1,
    },
}

FEATURE_BOUNDS_PATH = MODELS_DIR / "feature_bounds.json"
try:
    with open(FEATURE_BOUNDS_PATH, encoding="utf-8") as _f:
        _bounds_file = json.load(_f)
    NUMERIC_RANGES = _bounds_file["features"]
    missing = set(FULL_NUM_FEATURES) - set(NUMERIC_RANGES)
    if missing:
        raise ValueError(f"feature_bounds.json is missing {sorted(missing)}")
    _BOUNDS_SRC = "feature_bounds.json"
    logger.info(
        "[OK] Feature bounds from %s (%s rows)",
        FEATURE_BOUNDS_PATH.name,
        _bounds_file.get("_rows", "?"),
    )
except Exception as _bounds_err:
    NUMERIC_RANGES = _DEFAULT_NUMERIC_RANGES
    _BOUNDS_SRC = "hardcoded_defaults"
    logger.warning("[WARN] Feature bounds: using hardcoded defaults (%s)", _bounds_err)


def _fmt_bound(v: float) -> str:
    """Render a bound without a trailing '.0' so messages read '0-300', not '0.0-300.0'."""
    return str(int(v)) if float(v).is_integer() else str(v)


PLANTING_WINDOWS = {
    "Maha": {"plant_start": 10, "plant_end": 1},
    "Yala": {"plant_start": 4, "plant_end": 5},
    "Year-round": {"plant_start": 1, "plant_end": 12},
}
HARVEST_FALLBACK = {
    "Maha": {"harvest_start": 3, "harvest_end": 5},
    "Yala": {"harvest_start": 8, "harvest_end": 9},
    "Year-round": {"harvest_start": 1, "harvest_end": 12},
}
