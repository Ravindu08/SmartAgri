"""District rainfall, coordinates and weather codes."""

from typing import Dict

from app.utils.districts import DISTRICT_COORDS  # noqa: F401 — re-exported

# ── Weather module — Open-Meteo ───────────────────────────────────────────────

# Seasonal rainfall lookup (mm) per district — Sri Lanka Meteorological Dept averages.
# Maha = Oct–Feb (NE monsoon), Yala = May–Sep (SW monsoon), Year-round = annual mean.
# These are the climatological seasonal totals the crop model was trained against.
DISTRICT_SEASON_RAINFALL: Dict[str, Dict[str, int]] = {
    "Ampara": {"Maha": 1100, "Yala": 500, "Year-round": 1700},
    "Anuradhapura": {"Maha": 900, "Yala": 400, "Year-round": 1400},
    "Badulla": {"Maha": 800, "Yala": 700, "Year-round": 1750},
    "Batticaloa": {"Maha": 1200, "Yala": 500, "Year-round": 1700},
    "Colombo": {"Maha": 900, "Yala": 600, "Year-round": 1800},
    "Galle": {"Maha": 1200, "Yala": 900, "Year-round": 2500},
    "Gampaha": {"Maha": 850, "Yala": 550, "Year-round": 1750},
    "Hambantota": {"Maha": 700, "Yala": 350, "Year-round": 1100},
    "Jaffna": {"Maha": 800, "Yala": 300, "Year-round": 1100},
    "Kalutara": {"Maha": 1100, "Yala": 800, "Year-round": 2400},
    "Kandy": {"Maha": 1000, "Yala": 700, "Year-round": 2000},
    "Kegalle": {"Maha": 1200, "Yala": 800, "Year-round": 2600},
    "Kilinochchi": {"Maha": 850, "Yala": 350, "Year-round": 1250},
    "Kurunegala": {"Maha": 900, "Yala": 500, "Year-round": 1500},
    "Mannar": {"Maha": 750, "Yala": 300, "Year-round": 1100},
    "Matale": {"Maha": 900, "Yala": 600, "Year-round": 1800},
    "Matara": {"Maha": 1100, "Yala": 800, "Year-round": 2300},
    "Monaragala": {"Maha": 1000, "Yala": 500, "Year-round": 1800},
    "Mullaitivu": {"Maha": 900, "Yala": 400, "Year-round": 1350},
    "Nuwara Eliya": {"Maha": 700, "Yala": 900, "Year-round": 2000},
    "Polonnaruwa": {"Maha": 950, "Yala": 450, "Year-round": 1600},
    "Puttalam": {"Maha": 800, "Yala": 400, "Year-round": 1200},
    "Ratnapura": {"Maha": 1500, "Yala": 1100, "Year-round": 3500},
    "Trincomalee": {"Maha": 1000, "Yala": 500, "Year-round": 1600},
    "Vavuniya": {"Maha": 850, "Yala": 400, "Year-round": 1300},
}

# WMO weather codes (Open-Meteo) → {en, si, ta, icon}
_WMO_LABELS: Dict[int, Dict] = {
    0: {"en": "Clear Sky", "si": "පැහැදිලි අහස", "ta": "தெளிவான வானம்", "icon": "☀️"},
    1: {"en": "Mainly Clear", "si": "බොහෝ දුරට පැහැදිලි", "ta": "பெரும்பாலும் தெளிவானது", "icon": "🌤️"},
    2: {"en": "Partly Cloudy", "si": "අර්ධ වශයෙන් වළාකුළු", "ta": "பகுதி மேகமூட்டம்", "icon": "⛅"},
    3: {"en": "Overcast", "si": "සම්පූර්ණ වළාකුළු", "ta": "முழு மேகமூட்டம்", "icon": "☁️"},
    45: {"en": "Fog", "si": "මීදුම", "ta": "மூடுபனி", "icon": "🌫️"},
    48: {"en": "Icy Fog", "si": "ශීතල මීදුම", "ta": "பனி மூடுபனி", "icon": "🌫️"},
    51: {"en": "Light Drizzle", "si": "සැහැල්ලු පොද වැසි", "ta": "இலேசான தூறல்", "icon": "🌦️"},
    53: {"en": "Drizzle", "si": "පොද වැසි", "ta": "தூறல்", "icon": "🌦️"},
    55: {"en": "Heavy Drizzle", "si": "අධික පොද වැසි", "ta": "அதிகமான தூறல்", "icon": "🌦️"},
    61: {"en": "Light Rain", "si": "සැහැල්ලු වර්ෂාව", "ta": "இலேசான மழை", "icon": "🌦️"},
    63: {"en": "Rain", "si": "වර්ෂාව", "ta": "மழை", "icon": "🌧️"},
    65: {"en": "Heavy Rain", "si": "අධික වර්ෂාව", "ta": "கனமழை", "icon": "🌧️"},
    71: {"en": "Light Snow", "si": "සැහැල්ලු හිම", "ta": "இலேசான பனிவீழ்ச்சி", "icon": "🌨️"},
    73: {"en": "Snow", "si": "හිම", "ta": "பனிவீழ்ச்சி", "icon": "🌨️"},
    75: {"en": "Heavy Snow", "si": "අධික හිම", "ta": "கனமான பனிவீழ்ச்சி", "icon": "❄️"},
    77: {"en": "Snow Grains", "si": "හිම කැට", "ta": "பனித்துகள்கள்", "icon": "🌨️"},
    80: {"en": "Rain Showers", "si": "විටින් විට වැසි", "ta": "மழைப்பொழிவு", "icon": "🌦️"},
    81: {"en": "Rain Showers", "si": "විටින් විට වැසි", "ta": "மழைப்பொழிவு", "icon": "🌦️"},
    82: {"en": "Heavy Showers", "si": "තද වැසි", "ta": "கடும் மழைப்பொழிவு", "icon": "🌧️"},
    85: {"en": "Snow Showers", "si": "හිම ෂවරය", "ta": "பனி மழைப்பொழிவு", "icon": "🌨️"},
    86: {"en": "Heavy Snow Showers", "si": "අධික හිම ෂවරය", "ta": "கடும் பனி மழைப்பொழிவு", "icon": "❄️"},
    95: {"en": "Thunderstorm", "si": "ගිගුරුම් සහිත වැසි", "ta": "இடி மழை", "icon": "⛈️"},
    96: {"en": "Thunderstorm", "si": "ගිගුරුම් සහිත වැසි", "ta": "இடி மழை", "icon": "⛈️"},
    99: {"en": "Thunderstorm", "si": "ගිගුරුම් සහිත වැසි", "ta": "இடி மழை", "icon": "⛈️"},
}

_THUNDERSTORM_CODES = {95, 96, 99}


def _wmo_label(code: int, lang: str = "en") -> tuple:
    e = _WMO_LABELS.get(code, {"en": "Cloudy", "si": "වළාකුළු", "ta": "மேகமூட்டம்", "icon": "☁️"})
    return e.get(lang, e["en"]), e["icon"]
