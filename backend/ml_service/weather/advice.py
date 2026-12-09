"""Farming advice from the current weather."""

from typing import Dict, List

from ml_service.weather.data import _THUNDERSTORM_CODES

_ADVICE_TEXT = {
    "avoid_chem_rain": {
        "en": {
            "title": "Do Not Apply Chemicals — Rain Expected",
            "detail": "Rain forecast tomorrow ({rain} mm). Rain above 5 mm will wash pesticides and herbicides off before they are absorbed. Apply after the rain passes.",
        },
        "si": {
            "title": "රසායනික ද්‍රව්‍ය නොදමන්න — වර්ෂාව අපේක්ෂිතයි",
            "detail": "හෙට වර්ෂාව ({rain} mm). 5 mm ට වැඩි වර්ෂාව කෘමිනාශක සෝදා ගෙන යයි. වැස්ස ගිය පසු යෙදීම නිර්දේශ කෙරේ.",
        },
        "ta": {
            "title": "இரசாயனங்கள் தெளிக்காதீர்கள் — மழை எதிர்பார்க்கப்படுகிறது",
            "detail": "நாளை மழை ({rain} mm). 5 mm க்கு மேல் மழை பூச்சிக்கொல்லிகளைக் கழுவிவிடும். மழை நின்ற பிறகு தெளிக்கவும்.",
        },
    },
    "fert_good": {
        "en": {
            "title": "Good Time to Fertilize",
            "detail": "Rainfall of {rain} mm provides ideal soil moisture (30–60 mm) for fertilizer absorption. Apply now for best results.",
        },
        "si": {
            "title": "පොහොර යෙදීමට සුදුසු වේලාව",
            "detail": "වර්ෂාව {rain} mm — පොහොර අවශෝෂණයට ප්‍රශස්ත පාංශු තෙතමනය (30–60 mm). දැන් යෙදීම නිර්දේශ කෙරේ.",
        },
        "ta": {
            "title": "உரமிட சிறந்த நேரம்",
            "detail": "மழை அளவு {rain} mm — உரம் உறிஞ்சுவதற்குச் சிறந்த மண் ஈரப்பதம் (30–60 mm). இப்போது உரமிடவும்.",
        },
    },
    "fert_wet": {
        "en": {
            "title": "Avoid Fertilizing — Excessive Rain",
            "detail": "Rainfall of {rain} mm exceeds 60 mm. Heavy rain causes fertilizer runoff and leaching — nutrients will be lost before uptake.",
        },
        "si": {
            "title": "පොහොර නොදමන්න — අධික වර්ෂාව",
            "detail": "වර්ෂාව {rain} mm (60 mm ඉක්මවා). අධික වැස්ස නිසා පොහොර ගලා යයි — පෝෂකය අවශෝෂණ වීමට පෙර නැති වේ.",
        },
        "ta": {
            "title": "உரமிடாதீர்கள் — அதிகப்படியான மழை",
            "detail": "மழை {rain} mm (60 mm ஐ தாண்டியது). கடுமையான மழை உரத்தைக் கழுவிவிடும் — ஊட்டச்சத்து உறிஞ்சப்படுவதற்கு முன்பே போய்விடும்.",
        },
    },
    "fert_dry": {
        "en": {
            "title": "Fertilizing Not Recommended — Dry Soil",
            "detail": "Rainfall below 30 mm. Dry soil reduces fertilizer absorption. Water the field first or wait for moderate rain (30–60 mm) before applying fertilizer.",
        },
        "si": {
            "title": "පොහොර යෙදීම නිර්දේශ නොකෙරේ — වියළි පස",
            "detail": "වර්ෂාව 30 mm ට අඩු. වියළි පස පොහොර අවශෝෂණය අඩු කරයි. ජලය ලබා දෙන්න හෝ මධ්‍යස්ථ වර්ෂාවකට (30–60 mm) බලා සිටින්න.",
        },
        "ta": {
            "title": "உரமிட பரிந்துரைக்கப்படவில்லை — வறண்ட மண்",
            "detail": "மழை 30 mm க்குக் குறைவு. வறண்ட மண் உரம் உறிஞ்சுவதை குறைக்கும். வயலுக்கு நீர் பாய்ச்சவும் அல்லது மிதமான மழைக்கு (30–60 mm) காத்திருக்கவும்.",
        },
    },
    "disease_risk": {
        "en": {
            "title": "High Disease Risk",
            "detail": "Humidity is {hum}%. Monitor crops for fungal diseases (blight, rust, mildew). Improve air circulation where possible.",
        },
        "si": {
            "title": "ඉහළ රෝග අවදානම",
            "detail": "ආර්ද්‍රතාවය {hum}%. දිලීර රෝග (අංගමාරය, මලකඩ, පුස්) සඳහා බෝග නිරීක්ෂණය කරන්න. හැකි තැනක වාතාශ්‍රය වැඩිදියුණු කරන්න.",
        },
        "ta": {
            "title": "அதிக நோய் ஆபத்து",
            "detail": "ஈரப்பதம் {hum}%. பூஞ்சை நோய்களுக்கு (கருகல், துரு நோய், சாம்பல் நோய்) பயிர்களைக் கண்காணியுங்கள். முடிந்த இடங்களில் காற்றோட்டத்தை மேம்படுத்துங்கள்.",
        },
    },
    "increase_irr": {
        "en": {
            "title": "Increase Irrigation",
            "detail": "Temperature is {temp}°C. Heat stress reduces yield — water early morning or evening to minimise evaporation.",
        },
        "si": {
            "title": "ජලසේචනය වැඩි කරන්න",
            "detail": "උෂ්ණත්වය {temp}°C. තාප ආතතිය අස්වැන්න අඩු කරයි — වාෂ්පීකරණය අවම කිරීමට උදෑසන හෝ සවස ජලය ලබා දෙන්න.",
        },
        "ta": {
            "title": "நீர்ப்பாசனம் அதிகரிக்கவும்",
            "detail": "வெப்பநிலை {temp}°C. வெப்ப அழுத்தம் மகசூலை குறைக்கும் — ஆவியாதலை குறைக்க காலை அல்லது மாலையில் நீர் பாய்ச்சவும்.",
        },
    },
    "cold_stress": {
        "en": {
            "title": "Cold Stress Alert",
            "detail": "Temperature is {temp}°C. Sensitive crops (tomato, pepper, bean) may suffer chilling injury. Consider protective covering at night.",
        },
        "si": {
            "title": "ශීතල ආතතිය අනතුරු ඇඟවීම",
            "detail": "උෂ්ණත්වය {temp}°C. සංවේදී බෝග (තක්කාලි, මිරිස්, බෝංචි) ශීතල හානියට ලක් විය හැකිය. රාත්‍රී ආවරණ සලකා බලන්න.",
        },
        "ta": {
            "title": "குளிர் அழுத்த எச்சரிக்கை",
            "detail": "வெப்பநிலை {temp}°C. உணர்திறன் பயிர்கள் (தக்காளி, மிளகாய், பீன்ஸ்) குளிர் பாதிப்பிற்கு உள்ளாகலாம். இரவில் பாதுகாப்பு தேவை.",
        },
    },
    "avoid_spray": {
        "en": {
            "title": "Avoid Spraying",
            "detail": "Wind speed is {wind} km/h. Spraying pesticides or foliar fertilizers in high wind causes drift and uneven coverage.",
        },
        "si": {
            "title": "ඉසීමෙන් වළකින්න",
            "detail": "සුළං වේගය {wind} km/h. තද සුළඟේදී ඉසින දියර සුළඟට ගසාගෙන යයි. සුළඟ 15 km/h ට අඩු වූ විට ඉසින්න.",
        },
        "ta": {
            "title": "தெளிப்பதை தவிருங்கள்",
            "detail": "காற்று வேகம் {wind} km/h. அதிக காற்றில் தெளிப்பது பயனற்றது மற்றும் அருகிலுள்ள பயிர்களைப் பாதிக்கும்.",
        },
    },
    "thunderstorm": {
        "en": {
            "title": "Thunderstorm Warning",
            "detail": "Severe weather expected. Secure farm structures, stay indoors, and postpone all field operations.",
        },
        "si": {
            "title": "ගිගුරුම් අනතුරු ඇඟවීම",
            "detail": "දරුණු කාලගුණයක් අපේක්ෂිතයි. ගොවිපළ ඉදිකිරීම් ආරක්ෂා කරන්න, නිවස ඇතුළේ රැඳෙන්න. ක්ෂේත්‍ර ක්‍රියාකාරකම් කල් දමන්න.",
        },
        "ta": {
            "title": "இடியுடன் கூடிய புயல் எச்சரிக்கை",
            "detail": "கடுமையான வானிலை எதிர்பார்க்கப்படுகிறது. பண்ணை கட்டமைப்புகளைப் பாதுகாக்கவும், வீட்டினுள் இருக்கவும். வயல் பணிகளை ஒத்திவையுங்கள்.",
        },
    },
    "good_conditions": {
        "en": {
            "title": "Good Conditions for Field Work",
            "detail": "Low rainfall and moderate humidity create favourable conditions for land preparation, harvesting, or crop inspection.",
        },
        "si": {
            "title": "ක්ෂේත්‍ර කටයුතු සඳහා හොඳ කොන්දේසි",
            "detail": "අඩු වර්ෂාව සහ මධ්‍යස්ථ ආර්ද්‍රතාවය — ඉඩම් සකස් කිරීම, අස්වනු නෙළීම හෝ බෝග පරීක්ෂාවට ඉතා සුදුසුයි.",
        },
        "ta": {
            "title": "வயல் வேலைக்குச் சிறந்த நிலைமைகள்",
            "detail": "குறைந்த மழை மற்றும் மிதமான ஈரப்பதம் — நிலம் தயாரிப்பு, அறுவடை அல்லது பயிர் பரிசோதனைக்கு ஏற்றது.",
        },
    },
    "normal": {
        "en": {
            "title": "Normal Conditions",
            "detail": "Weather conditions are within normal range. Continue regular farm activities.",
        },
        "si": {
            "title": "සාමාන්‍ය කොන්දේසි",
            "detail": "කාලගුණ කොන්දේසි සාමාන්‍ය පරාසය තුළ. නිත්‍ය ගොවිතැන් ක්‍රියාකාරකම් ඉදිරියට ගෙන යන්න.",
        },
        "ta": {
            "title": "சாதாரண நிலைமைகள்",
            "detail": "வானிலை நிலைமைகள் சாதாரண வரம்பில் உள்ளன. வழக்கமான பண்ணை நடவடிக்கைகளைத் தொடருங்கள்.",
        },
    },
}


def _agricultural_advice(
    temp: float,
    humidity: float,
    wind_kph: float,
    rain_today_mm: float,
    rain_tomorrow_mm: float,
    weather_code: int,
    precip_prob_tomorrow: float = 0.0,
    rain_today_total: float = 0.0,
    lang: str = "en",
) -> List[Dict[str, str]]:
    L = lang if lang in ("si", "ta") else "en"
    advice = []

    # Chemical spraying: rain >= 5 mm tomorrow will wash off pesticides/herbicides
    if rain_tomorrow_mm >= 5:
        d = _ADVICE_TEXT["avoid_chem_rain"][L]
        advice.append(
            {
                "type": "warning",
                "icon": "🚫",
                "title": d["title"],
                "detail": d["detail"].format(rain=f"{rain_tomorrow_mm:.0f}"),
            }
        )

    # Fertilizing: soil moisture based on today's total + tomorrow's forecast
    # < 30 mm → dry (poor absorption), 30–60 mm → ideal, > 60 mm → runoff risk
    soil_mm = max(rain_today_total, rain_tomorrow_mm)
    if soil_mm > 60:
        d = _ADVICE_TEXT["fert_wet"][L]
        advice.append(
            {
                "type": "warning",
                "icon": "🌊",
                "title": d["title"],
                "detail": d["detail"].format(rain=f"{soil_mm:.0f}"),
            }
        )
    elif soil_mm >= 30:
        d = _ADVICE_TEXT["fert_good"][L]
        advice.append(
            {
                "type": "action",
                "icon": "🌿",
                "title": d["title"],
                "detail": d["detail"].format(rain=f"{soil_mm:.0f}"),
            }
        )
    elif soil_mm < 5:
        # Only flag explicitly when it's very dry (< 5 mm), to avoid noise on typical days
        d = _ADVICE_TEXT["fert_dry"][L]
        advice.append(
            {
                "type": "info",
                "icon": "🏜️",
                "title": d["title"],
                "detail": d["detail"].format(rain=f"{soil_mm:.0f}"),
            }
        )

    if humidity > 80:
        d = _ADVICE_TEXT["disease_risk"][L]
        advice.append(
            {
                "type": "risk",
                "icon": "🦠",
                "title": d["title"],
                "detail": d["detail"].format(hum=f"{humidity:.0f}"),
            }
        )

    if temp > 35:
        d = _ADVICE_TEXT["increase_irr"][L]
        advice.append(
            {
                "type": "action",
                "icon": "💧",
                "title": d["title"],
                "detail": d["detail"].format(temp=f"{temp:.1f}"),
            }
        )

    if temp < 15:
        d = _ADVICE_TEXT["cold_stress"][L]
        advice.append(
            {
                "type": "risk",
                "icon": "🥶",
                "title": d["title"],
                "detail": d["detail"].format(temp=f"{temp:.1f}"),
            }
        )

    if wind_kph > 30:
        d = _ADVICE_TEXT["avoid_spray"][L]
        advice.append(
            {
                "type": "warning",
                "icon": "💨",
                "title": d["title"],
                "detail": d["detail"].format(wind=f"{wind_kph:.0f}"),
            }
        )

    if weather_code in _THUNDERSTORM_CODES:
        d = _ADVICE_TEXT["thunderstorm"][L]
        advice.append(
            {
                "type": "danger",
                "icon": "⛈️",
                "title": d["title"],
                "detail": d["detail"],
            }
        )

    if rain_today_mm < 1 and humidity < 50 and temp > 28:
        d = _ADVICE_TEXT["good_conditions"][L]
        advice.append(
            {
                "type": "action",
                "icon": "☀️",
                "title": d["title"],
                "detail": d["detail"],
            }
        )

    if not advice:
        d = _ADVICE_TEXT["normal"][L]
        advice.append(
            {
                "type": "info",
                "icon": "✅",
                "title": d["title"],
                "detail": d["detail"],
            }
        )

    return advice
