"""Request and response models."""
from datetime import date as _date
from pydantic import BaseModel
from pydantic import field_validator
from typing import Dict
from typing import List
from typing import Optional
import math
import uuid as _uuid
from ml_service.predict.constants import (
    FULL_NUM_FEATURES,
    NUMERIC_RANGES,
    VALID_AGRO_ZONES,
    VALID_IRRIGATION,
    VALID_SEASONS,
    VALID_SOIL_TYPES,
    _fmt_bound,
)


# ── Pydantic models ───────────────────────────────────────────────────────────
class FullModeRequest(BaseModel):
    Soil_Type:   str
    Agro_Zone:   str
    Irrigation:  str
    Season:      str
    District:    Optional[str] = None
    N:           float
    P:           float
    K:           float
    Temperature: float
    Rainfall:    float
    pH:          float
    Humidity:    float

    @field_validator("Soil_Type")
    @classmethod
    def validate_soil(cls, v):
        if v not in VALID_SOIL_TYPES:
            raise ValueError(f"Invalid Soil_Type '{v}'.")
        return v

    @field_validator("Agro_Zone")
    @classmethod
    def validate_zone(cls, v):
        if v not in VALID_AGRO_ZONES:
            raise ValueError(f"Invalid Agro_Zone '{v}'.")
        return v

    @field_validator("Irrigation")
    @classmethod
    def validate_irrigation(cls, v):
        if v not in VALID_IRRIGATION:
            raise ValueError(f"Invalid Irrigation '{v}'. Must be: Rainfed, Irrigated, or Supplemental.")
        return v

    @field_validator("Season")
    @classmethod
    def validate_season(cls, v):
        if v not in VALID_SEASONS:
            raise ValueError(f"Invalid Season '{v}'. Must be: Maha, Yala, or Year-round.")
        return v

    @field_validator(*FULL_NUM_FEATURES)
    @classmethod
    def validate_numeric_range(cls, v, info):
        """Range-check every numeric feature against the shared NUMERIC_RANGES table.

        NaN/Infinity are checked first only to give a clearer message than the
        range one they would otherwise fall through to.
        """
        spec = NUMERIC_RANGES[info.field_name]
        if not math.isfinite(v):
            raise ValueError(f"{info.field_name} must be a finite number.")
        lo, hi = spec["min"], spec["max"]
        if not (lo <= v <= hi):
            raise ValueError(
                f"{info.field_name} must be {_fmt_bound(lo)}-{_fmt_bound(hi)}{spec['suffix']}."
            )
        return v


class XAIFeature(BaseModel):
    feature:   str
    label:     str
    label_si:  str = ""
    label_ta:  str = ""
    score:     float
    direction: str
    value:     Optional[float] = None
    ideal_min: Optional[float] = None
    ideal_max: Optional[float] = None


class Warning(BaseModel):
    field:      str
    message_en: str
    message_si: str
    message_ta: str


class PlantingCalendar(BaseModel):
    plant_start:   int
    plant_end:     int
    harvest_start: int
    harvest_end:   int


class CropInfo(BaseModel):
    crop_duration_min:   Optional[float] = None
    crop_duration_max:   Optional[float] = None
    water_required_min:  Optional[float] = None
    water_required_max:  Optional[float] = None
    rainfall_min:        Optional[float] = None
    rainfall_max:        Optional[float] = None
    ph_min:              Optional[float] = None
    ph_max:              Optional[float] = None
    n_min:               Optional[float] = None
    n_max:               Optional[float] = None
    p_min:               Optional[float] = None
    p_max:               Optional[float] = None
    k_min:               Optional[float] = None
    k_max:               Optional[float] = None
    temp_min:            Optional[float] = None
    temp_max:            Optional[float] = None
    humidity_min:        Optional[float] = None
    humidity_max:        Optional[float] = None


class CropPrediction(BaseModel):
    crop:       str
    confidence: float
    crop_info:  Optional[CropInfo] = None


class PredictionResponse(BaseModel):
    mode:              str
    recommended_crop:  str
    confidence:        float
    low_confidence:    bool
    top_3:             List[CropPrediction]
    explanations:      List[str]
    xai_features:      List[XAIFeature]
    xai_is_global:     bool
    xai_summary:       Dict[str, str]
    warnings:          List[Warning]
    planting_calendar: Optional[PlantingCalendar] = None
    crop_info:         Optional[CropInfo] = None


class SuccessResponse(BaseModel):
    success: bool
    data:    PredictionResponse


# How far a planting date may sit from today. Past allows back-filling an
# already-running cultivation; future allows planning the next season.
PLANTING_DATE_MAX_PAST_DAYS   = 365 * 5
PLANTING_DATE_MAX_FUTURE_DAYS = 365 * 2


class StartCultivationRequest(BaseModel):
    user_id:       str
    crop:          str
    planting_date: str            # ISO date YYYY-MM-DD
    district:      Optional[str] = None
    crop_id:       Optional[str] = None   # UUID of the crops table row
    farm_id:       Optional[str] = None   # UUID of the farms table row

    @field_validator("user_id", "crop")
    @classmethod
    def validate_non_blank(cls, v, info):
        if not v or not v.strip():
            raise ValueError(f"{info.field_name} must not be blank.")
        return v.strip()

    @field_validator("planting_date")
    @classmethod
    def validate_planting_date(cls, v):
        """Reject anything _gen_cultivation_tasks could not build a schedule from.

        Without this the task generator returns an empty list and the session is
        still created — a cultivation with no tasks and no error shown.
        """
        try:
            pd = _date.fromisoformat(v)
        except (ValueError, TypeError):
            raise ValueError(f"planting_date '{v}' is not a valid ISO date (YYYY-MM-DD).")
        delta = (pd - _date.today()).days
        if delta < -PLANTING_DATE_MAX_PAST_DAYS:
            raise ValueError(f"planting_date '{v}' is too far in the past.")
        if delta > PLANTING_DATE_MAX_FUTURE_DAYS:
            raise ValueError(f"planting_date '{v}' is too far in the future.")
        return v

    @field_validator("crop_id", "farm_id")
    @classmethod
    def validate_optional_uuid(cls, v, info):
        if v is None or v == "":
            return None
        try:
            _uuid.UUID(v)
        except (ValueError, AttributeError, TypeError):
            raise ValueError(f"{info.field_name} '{v}' is not a valid UUID.")
        return v


class TaskStatusUpdate(BaseModel):
    status: str  # done | skipped | pending | overdue
    photo: Optional[str] = None  # data URI (image/*) captured when marking the task done
