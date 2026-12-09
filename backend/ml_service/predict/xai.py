"""Why the model chose a crop, and input warnings."""
import numpy as np
from ml_service.predict.constants import NUMERIC_RANGES
from ml_service.schemas import Warning, XAIFeature


# ── XAI helpers ───────────────────────────────────────────────────────────────
FEATURE_LABELS = {
    "N":                   {"en": "Nitrogen (N)",    "si": "නයිට්‍රජන් (N)",     "ta": "நைட்ரஜன் (N)"},
    "P":                   {"en": "Phosphorus (P)",  "si": "පොස්පරස් (P)",       "ta": "பாஸ்பரஸ் (P)"},
    "K":                   {"en": "Potassium (K)",   "si": "පොටෑසියම් (K)",      "ta": "பொட்டாசியம் (K)"},
    "Temperature":         {"en": "Temperature",     "si": "උෂ්ණත්වය",            "ta": "வெப்பநிலை"},
    "Rainfall":            {"en": "Rainfall",        "si": "වර්ෂාපතනය",           "ta": "மழைவீழ்ச்சி"},
    "pH":                  {"en": "Soil pH",         "si": "පාංශු pH",            "ta": "மண் pH"},
    "Humidity":            {"en": "Humidity",        "si": "ආර්ද්‍රතාවය",         "ta": "ஈரப்பதம்"},
    "NPK_Sum":             {"en": "Total nutrients", "si": "මුළු පෝෂක ප්‍රමාණය", "ta": "மொத்த ஊட்டச்சத்து"},
    "N_P_Ratio":           {"en": "N:P balance",     "si": "N:P සමතුලිතතාව",     "ta": "N:P சமநிலை"},
    "N_K_Ratio":           {"en": "N:K balance",     "si": "N:K සමතුලිතතාව",     "ta": "N:K சமநிலை"},
    "P_K_Ratio":           {"en": "P:K balance",     "si": "P:K සමතුලිතතාව",     "ta": "P:K சமநிலை"},
    "Rainfall_Temp_Ratio": {"en": "Climate index",   "si": "දේශගුණ දර්ශකය",      "ta": "காலநிலை குறியீடு"},
    "pH_Squared":          {"en": "pH sensitivity",  "si": "pH සංවේදීතාව",        "ta": "pH உணர்திறன்"},
}


def get_feature_contributions(rf_model, X_input: np.ndarray, pred_class_idx: int,
                               feature_names: list, top_n: int = 6) -> list:
    """Per-prediction feature contributions via RF decision-path traversal.

    Walks up to MAX_TREES individual decision trees that voted for the predicted
    class, accumulating impurity reduction at each split node.
    """
    contribs = np.zeros(X_input.shape[1])
    votes = 0
    MAX_TREES = 50
    for tree in rf_model.estimators_:
        if votes >= MAX_TREES:
            break
        if tree.predict(X_input)[0] != pred_class_idx:
            continue
        votes += 1
        node_indicator = tree.decision_path(X_input)
        node_ids = node_indicator.indices
        tree_ = tree.tree_
        for node_id in node_ids[:-1]:
            feat_idx = tree_.feature[node_id]
            if feat_idx < 0:
                continue
            l, r = tree_.children_left[node_id], tree_.children_right[node_id]
            n = tree_.n_node_samples[node_id]
            decrease = (
                tree_.impurity[node_id]
                - tree_.n_node_samples[l] / n * tree_.impurity[l]
                - tree_.n_node_samples[r] / n * tree_.impurity[r]
            )
            contribs[feat_idx] += decrease
    if votes > 0:
        contribs /= votes
    total = contribs.sum()
    if total > 0:
        contribs /= total
    top_idx = np.argsort(contribs)[-top_n:][::-1]
    results = []
    for i in top_idx:
        feat = feature_names[i]
        label_map = FEATURE_LABELS.get(feat, {"en": feat, "si": feat, "ta": feat})
        results.append({
            "feature":  feat,
            "label":    label_map["en"],
            "label_si": label_map["si"],
            "label_ta": label_map["ta"],
            "score":    float(contribs[i]),
        })
    return results


def build_xai_features(raw_contribs: list, user_inputs: dict, ci: dict) -> list:
    """Attach user values and ideal ranges; derive direction from value vs ideal range."""
    CI_MAP = {
        "N":           ("n_min",    "n_max"),
        "P":           ("p_min",    "p_max"),
        "K":           ("k_min",    "k_max"),
        "Temperature": ("temp_min", "temp_max"),
        "Rainfall":    ("rainfall_min", "rainfall_max"),
        "pH":          ("ph_min",   "ph_max"),
        "Humidity":    ("humidity_min", "humidity_max"),
    }
    out = []
    for c in raw_contribs:
        feat = c["feature"]
        val  = user_inputs.get(feat)
        imin = imax = None
        if ci and feat in CI_MAP:
            imin = ci.get(CI_MAP[feat][0])
            imax = ci.get(CI_MAP[feat][1])
        if val is not None and imin is not None and imax is not None:
            direction = "positive" if imin <= val <= imax else "negative"
        else:
            direction = "neutral"
        out.append(XAIFeature(
            feature=feat,
            label=c["label"],
            label_si=c.get("label_si", c["label"]),
            label_ta=c.get("label_ta", c["label"]),
            score=c["score"],
            direction=direction,
            value=val,
            ideal_min=imin,
            ideal_max=imax,
        ))
    return out


def generate_xai_summary(xai_features: list, crop: str, user_inputs: dict) -> dict:
    """Generate a 2-3 sentence natural-language explanation in all 3 languages."""
    top = xai_features[:3]
    parts_en, parts_si, parts_ta = [], [], []
    for f in top:
        feat = f.feature
        val  = f.value
        lbl  = FEATURE_LABELS.get(feat, {"en": f.label, "si": f.label, "ta": f.label})
        if val is not None and f.ideal_min is not None and f.ideal_max is not None:
            if f.ideal_min <= val <= f.ideal_max:
                parts_en.append(f"your {lbl['en']} of {val:.1f} is within the ideal range")
                parts_si.append(f"ඔබේ {lbl['si']} {val:.1f} සුදුසු පරාසය තුළ ඇත")
                parts_ta.append(f"உங்கள் {lbl['ta']} {val:.1f} சரியான வரம்பில் உள்ளது")
            elif val < f.ideal_min:
                parts_en.append(f"your {lbl['en']} ({val:.1f}) is below ideal - consider enriching")
                parts_si.append(f"ඔබේ {lbl['si']} ({val:.1f}) සුදුසු ප්‍රමාණයට අඩු ය")
                parts_ta.append(f"உங்கள் {lbl['ta']} ({val:.1f}) சரியான அளவுக்குக் கீழே உள்ளது")
            else:
                parts_en.append(f"your {lbl['en']} ({val:.1f}) is higher than ideal")
                parts_si.append(f"ඔබේ {lbl['si']} ({val:.1f}) සුදුසු ප්‍රමාණයට වැඩි ය")
                parts_ta.append(f"உங்கள் {lbl['ta']} ({val:.1f}) சரியான அளவை விட அதிகமாக உள்ளது")
        else:
            parts_en.append(f"{lbl['en']} was a key factor")
            parts_si.append(f"{lbl['si']} ප්‍රධාන සාධකයකි")
            parts_ta.append(f"{lbl['ta']} முக்கிய காரணியாக இருந்தது")

    def join_en(p):
        if not p: return ""
        if len(p) == 1: return p[0].capitalize() + "."
        return p[0].capitalize() + ", " + " and ".join(p[1:]) + "."

    return {
        "en": f"{crop} was recommended because {join_en(parts_en)}",
        "si": f"{crop} නිර්දේශ කළේ මේ හේතු නිසා: {', '.join(parts_si)}.",
        "ta": f"{crop} பரிந்துரைக்கப்பட்டது ஏனெனில்: {', '.join(parts_ta)}.",
    }


def check_warnings(user_inputs: dict) -> list:
    """Flag values that sit in the sparse tails of the training distribution.

    Previously used a ±3σ band, which did not work on these features: N, P, K
    and Rainfall are right-skewed, so mean-3σ fell BELOW ZERO (N: -25.2,
    Rainfall: -605.1) and a reading of 0 was never flagged. Uses the 1st-99th
    percentile from the data instead, which cannot go outside the real range.
    """
    field_labels = {
        "N":           {"en": "Nitrogen (N)",   "si": "නයිට්‍රජන් (N)",  "ta": "நைட்ரஜன் (N)"},
        "P":           {"en": "Phosphorus (P)", "si": "පොස්පරස් (P)",    "ta": "பாஸ்பரஸ் (P)"},
        "K":           {"en": "Potassium (K)",  "si": "පොටෑසියම් (K)",   "ta": "பொட்டாசியம் (K)"},
        "Temperature": {"en": "Temperature",    "si": "උෂ්ණත්වය",         "ta": "வெப்பநிலை"},
        "Rainfall":    {"en": "Rainfall",       "si": "වර්ෂාපතනය",        "ta": "மழைவீழ்ச்சி"},
        "pH":          {"en": "Soil pH",        "si": "පාංශු pH",         "ta": "மண் pH"},
        "Humidity":    {"en": "Humidity",       "si": "ආර්ද්‍රතාවය",      "ta": "ஈரப்பதம்"},
    }
    warnings = []
    for field, spec in NUMERIC_RANGES.items():
        val = user_inputs.get(field)
        if val is None:
            continue
        lo, hi = spec.get("warn_min"), spec.get("warn_max")
        if lo is None or hi is None:
            continue
        if val < lo or val > hi:
            lbl = field_labels[field]
            warnings.append(Warning(
                field=field,
                message_en=f"{lbl['en']} value {val} is unusual - prediction may be less reliable.",
                message_si=f"{lbl['si']} අගය {val} අසාමාන්‍ය ය — අනාවැකිය අඩු විශ්වාසදායී විය හැකිය.",
                message_ta=f"{lbl['ta']} மதிப்பு {val} அசாதாரணமானது — கணிப்பு நம்பகத்தன்மை குறையலாம்.",
            ))
    return warnings
