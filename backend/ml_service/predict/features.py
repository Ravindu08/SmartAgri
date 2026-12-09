"""Model input, calibration, top three and the planting calendar."""
from typing import Optional
import numpy as np
from ml_service.schemas import CropInfo, PlantingCalendar
from ml_service.predict.constants import FULL_CAT_FEATURES, HARVEST_FALLBACK, PLANTING_WINDOWS
from ml_service.predict.model import _full_feature_set, crop_info_db


# ── Input builders (numpy, no pandas) ────────────────────────────────────────
def _build_full_input(data: dict, feature_columns: list) -> np.ndarray:
    """Build full-mode input array from request dict without pandas."""
    N = float(data["N"]); P = float(data["P"]); K = float(data["K"])
    T = float(data["Temperature"]); R = float(data["Rainfall"])
    pH = float(data["pH"])
    row = {
        "N": N, "P": P, "K": K, "Temperature": T,
        "Rainfall": R, "pH": pH, "Humidity": float(data["Humidity"]),
        "N_P_Ratio":           N / (P + 1),
        "N_K_Ratio":           N / (K + 1),
        "P_K_Ratio":           P / (K + 1),
        "NPK_Sum":             N + P + K,
        "Rainfall_Temp_Ratio": R / (T + 1),
        "pH_Squared":          pH ** 2,
    }
    for col in FULL_CAT_FEATURES:
        ohe_col = f"{col}_{data[col]}"
        if ohe_col in _full_feature_set:
            row[ohe_col] = 1
    return np.array([[row.get(col, 0.0) for col in feature_columns]], dtype=np.float64)


# ── Shared helpers ────────────────────────────────────────────────────────────
def _apply_temperature(proba: np.ndarray, T: float) -> np.ndarray:
    if abs(T - 1.0) < 1e-4:
        return proba
    log_p = np.log(proba + 1e-12) / T
    log_p -= log_p.max()
    p = np.exp(log_p)
    return p / p.sum()


def _build_top3(proba: np.ndarray, label_enc):
    top3_idx   = np.argsort(proba)[-3:][::-1]
    top3_crops = label_enc.inverse_transform(top3_idx)
    top3_conf  = proba[top3_idx]
    return top3_crops, top3_conf


def _get_crop_info(crop_name: str) -> Optional[CropInfo]:
    if crop_name in crop_info_db:
        return CropInfo(**crop_info_db[crop_name])
    return None


def _get_calendar(season: str, crop_name: Optional[str] = None) -> Optional[PlantingCalendar]:
    window = PLANTING_WINDOWS.get(season)
    if not window:
        return None
    plant_start = window["plant_start"]
    plant_end   = window["plant_end"]
    if season == "Year-round":
        return PlantingCalendar(plant_start=1, plant_end=12, harvest_start=1, harvest_end=12)
    ci = crop_info_db.get(crop_name) if crop_name else None
    if ci and ci.get("crop_duration_min") and ci.get("crop_duration_max"):
        months_min    = max(1, round(ci["crop_duration_min"] / 30))
        months_max    = max(1, round(ci["crop_duration_max"] / 30))
        harvest_start = ((plant_start - 1 + months_min) % 12) + 1
        harvest_end   = ((plant_end   - 1 + months_max) % 12) + 1
    else:
        fb = HARVEST_FALLBACK.get(season, {})
        harvest_start = fb.get("harvest_start", 1)
        harvest_end   = fb.get("harvest_end",   12)
    return PlantingCalendar(
        plant_start=plant_start, plant_end=plant_end,
        harvest_start=harvest_start, harvest_end=harvest_end,
    )
