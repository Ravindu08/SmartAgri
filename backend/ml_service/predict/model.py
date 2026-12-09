"""The trained model and crop facts, loaded once at import."""
import joblib
import json
import logging
from ml_service.config import MODELS_DIR


logger = logging.getLogger("smartagri")

CROP_INFO_PATH = MODELS_DIR / "crop_info.json"


def _load(path, label):
    try:
        obj = joblib.load(path)
        logger.info("[OK] %s", label)
        return obj
    except Exception as e:
        logger.warning("[WARN] %s: %s", label, e)
        return None


full_model      = _load(MODELS_DIR / "crop_model_full.pkl",    "Full model")
full_label_enc  = _load(MODELS_DIR / "label_encoder_full.pkl", "Full label encoder")
full_model_info = _load(MODELS_DIR / "model_info_full.pkl",    "Full model info")

try:
    with open(CROP_INFO_PATH) as f:
        crop_info_db = json.load(f)
    logger.info("[OK] Crop info (%d crops)", len(crop_info_db))
except Exception as e:
    crop_info_db = {}
    logger.warning("[WARN] Crop info: %s", e)


_full_feature_set = set(full_model_info["feature_columns"]) if full_model_info else set()

# Extract RF from ensemble for XAI (RF trees support decision-path traversal)
_xai_rf_model = None
if full_model is not None and hasattr(full_model, "named_estimators_"):
    _xai_rf_model = full_model.named_estimators_.get("rf")
    if _xai_rf_model is not None:
        logger.info("[OK] RF sub-model extracted for XAI")

# NOTE: the model artefact also carries per-feature mean/std under "train_stats".
# It is no longer read here: it only fed the ±3σ warning band, which was replaced
# by the percentile bounds in NUMERIC_RANGES (see check_warnings for why).

_cal_T = float(full_model_info.get("calibration_temperature", 1.0)) if full_model_info else 1.0
logger.info("[OK] Calibration temperature T=%.4f", _cal_T)
