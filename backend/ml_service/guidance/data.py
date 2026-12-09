"""Crop guidance text and its Sinhala and Tamil forms."""

import json
import logging
from typing import Optional

from ml_service.config import MODELS_DIR

logger = logging.getLogger("smartagri")

GUIDANCE_PATH = MODELS_DIR / "crop_guidance.json"
try:
    with open(GUIDANCE_PATH, encoding="utf-8") as f:
        crop_guidance_db = json.load(f)
    logger.info("[OK] Crop guidance (%d crops)", len(crop_guidance_db))
except Exception as e:
    crop_guidance_db = {}
    logger.warning("[WARN] Crop guidance: %s", e)


def _build_guidance_text_index(node, index: dict) -> dict:
    """Map every English guidance string that has `_si`/`_ta` siblings to those translations.

    Cultivation tasks are stored in English (copied from the guidance when a
    session starts), so this index is how they are shown in Sinhala/Tamil —
    including tasks created before the translations existed.
    """
    if isinstance(node, list):
        for item in node:
            _build_guidance_text_index(item, index)
    elif isinstance(node, dict):
        for key, val in node.items():
            if key.endswith(("_si", "_ta")) or key == "local_name":
                continue
            si, ta = node.get(f"{key}_si"), node.get(f"{key}_ta")
            if isinstance(val, str) and isinstance(si, str):
                index.setdefault(val, {"si": si, "ta": ta or ""})
            elif isinstance(val, list) and isinstance(si, list) and len(si) == len(val):
                for en, s, t in zip(val, si, ta or [""] * len(val), strict=False):
                    if isinstance(en, str):
                        index.setdefault(en, {"si": s, "ta": t})
            else:
                _build_guidance_text_index(val, index)
    return index


_guidance_text_index = _build_guidance_text_index(crop_guidance_db, {})

# Labels for the task titles _gen_cultivation_tasks composes itself.
_TASK_TITLE_LABELS = {
    "fertilize": {"si": "පොහොර යොදන්න", "ta": "உரமிடுங்கள்"},
    "irrigation": {"si": "ජලසම්පාදන පරීක්ෂාව", "ta": "நீர்ப்பாசனச் சோதனை"},
    "Fertilization": {"si": "පොහොර යෙදීම", "ta": "உரமிடல்"},
}
_FERT_TITLE_PREFIX = "Fertilize: "
_IRRIG_TITLE_PREFIX = "Irrigation check — "


def _localize_task(task: dict) -> dict:
    """Add title/description/why/stage_name `_si` and `_ta` fields to a task dict (in place)."""

    def tr(text: str, lang: str) -> Optional[str]:
        return (_guidance_text_index.get(text) or {}).get(lang) or None

    title = task.get("title") or ""
    for lang in ("si", "ta"):
        if title.startswith(_FERT_TITLE_PREFIX):
            part = title[len(_FERT_TITLE_PREFIX) :]
            loc_title = f"{_TASK_TITLE_LABELS['fertilize'][lang]}: {tr(part, lang) or part}"
        elif title.startswith(_IRRIG_TITLE_PREFIX):
            part = title[len(_IRRIG_TITLE_PREFIX) :]
            loc_title = f"{_TASK_TITLE_LABELS['irrigation'][lang]} — {tr(part, lang) or part}"
        else:
            loc_title = tr(title, lang)
        if loc_title:
            task[f"title_{lang}"] = loc_title
        stage = task.get("stage_name") or ""
        loc_stage = _TASK_TITLE_LABELS.get(stage, {}).get(lang) or tr(stage, lang)
        if loc_stage:
            task[f"stage_name_{lang}"] = loc_stage
        for key in ("description", "why"):
            loc = tr(task.get(key) or "", lang)
            if loc:
                task[f"{key}_{lang}"] = loc
    return task


# Pre-compute feature sets for O(1) column lookup during inference
