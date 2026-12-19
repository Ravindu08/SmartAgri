"""POST /predict/full."""

import logging

import numpy as np
from fastapi import APIRouter, HTTPException, Request
from prometheus_client import Counter

from app.core.limiter import limiter, scaled
from ml_service.cache import _cache_key, get_prediction, set_prediction
from ml_service.predict.features import (
    _apply_temperature,
    _build_full_input,
    _build_top3,
    _get_calendar,
    _get_crop_info,
)
from ml_service.predict.model import (
    _cal_T,
    _xai_rf_model,
    crop_info_db,
    full_label_enc,
    full_model,
    full_model_info,
)
from ml_service.predict.xai import (
    build_xai_features,
    check_warnings,
    generate_xai_summary,
    get_feature_contributions,
)
from ml_service.schemas import CropPrediction, FullModeRequest, PredictionResponse, SuccessResponse

logger = logging.getLogger("smartagri")

router = APIRouter()

# Predictions per minute on the dashboard; "source" tells the cache from the model.
PREDICTIONS = Counter("smartagri_predictions_total", "Crop predictions answered", ["source"])


@router.post("/predict/full", response_model=SuccessResponse)
@limiter.limit(scaled("20/minute"))
async def predict_full(request: Request, body: FullModeRequest):
    if full_model is None:
        raise HTTPException(503, "Full model not loaded. Run train_full_model.py.")
    if _xai_rf_model is None:
        raise HTTPException(503, "RF sub-model not available for XAI. Retrain the full model.")
    try:
        data = body.model_dump()
        cache_key = _cache_key(data)
        if stored := await get_prediction(cache_key):
            cached = SuccessResponse.model_validate_json(stored)
            logger.info("full cache hit | crop=%s", cached.data.recommended_crop)
            PREDICTIONS.labels("cache").inc()
            return cached

        logger.info("full predict | zone=%s season=%s", data.get("Agro_Zone"), data.get("Season"))

        input_arr = _build_full_input(data, full_model_info["feature_columns"])

        proba_raw = full_model.predict_proba(input_arr)[0]
        proba = _apply_temperature(proba_raw, _cal_T)
        pred_idx = int(np.argmax(proba))
        predicted_crop = full_label_enc.inverse_transform([pred_idx])[0]
        top3_crops, top3_conf = _build_top3(proba, full_label_enc)
        low_conf = bool(float(top3_conf[0]) < 0.60)

        ci = crop_info_db.get(predicted_crop)

        raw_contribs = get_feature_contributions(
            _xai_rf_model,
            input_arr,
            pred_idx,
            full_model_info["feature_columns"],
            top_n=6,
        )
        xai_features = build_xai_features(raw_contribs, data, ci)
        xai_summary = generate_xai_summary(xai_features, predicted_crop, data)
        warnings_list = check_warnings(data)

        top3_out = [
            CropPrediction(crop=c, confidence=float(v), crop_info=_get_crop_info(c))
            for c, v in zip(top3_crops, top3_conf, strict=False)
        ]
        expl = [
            f"Rainfall {data['Rainfall']} mm · {data['Temperature']}°C",
            f"pH {data['pH']} · {data['Soil_Type']}",
            f"N {data['N']} · P {data['P']} · K {data['K']} kg/ha",
            f"{data['Humidity']}% humidity · {data['Irrigation']} · {data['Season']}",
        ]

        result = SuccessResponse(
            success=True,
            data=PredictionResponse(
                mode="full",
                recommended_crop=predicted_crop,
                confidence=float(top3_conf[0]),
                low_confidence=low_conf,
                top_3=top3_out,
                explanations=expl,
                xai_features=xai_features,
                xai_is_global=False,
                xai_summary=xai_summary,
                warnings=warnings_list,
                planting_calendar=_get_calendar(data["Season"], predicted_crop),
                crop_info=_get_crop_info(predicted_crop),
            ),
        )
        await set_prediction(cache_key, result.model_dump_json())
        PREDICTIONS.labels("model").inc()
        logger.info(
            "full result | crop=%s conf=%.2f low=%s", predicted_crop, float(top3_conf[0]), low_conf
        )
        return result

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("predict_full error")
        raise HTTPException(500, f"Prediction error: {e}") from e
