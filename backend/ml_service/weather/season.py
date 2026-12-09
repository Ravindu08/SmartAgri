"""Which season it is and its dates so far."""
from datetime import date as _date
from datetime import timedelta as _timedelta
from typing import Optional
import calendar as _calendar


def _season_date_range(season: Optional[str] = None) -> tuple:
    """Returns (season_name, start_date_str, end_date_str) for the given or current Sri Lanka season.

    If season is provided (Maha/Yala/Year-round), returns the most recent window for that season.
    If omitted, auto-detects from the current calendar date (used by WeatherLocationPicker/CropGuidance).
    """
    today = _date.today()
    m = today.month
    y = today.year
    yesterday = today - _timedelta(days=1)   # archive API lags 1 day

    if season == "Maha":
        # Most recent Maha window (Oct–Feb).
        if m >= 10:                          # Oct–Dec: Maha in progress this year
            start = _date(y, 10, 1)
            end   = yesterday
        elif m <= 2:                         # Jan–Feb: Maha still ongoing (started last Oct)
            start = _date(y - 1, 10, 1)
            end   = yesterday
        else:                                # Mar–Sep: last completed Maha
            start = _date(y - 1, 10, 1)
            end   = _date(y, 2, _calendar.monthrange(y, 2)[1])  # handles leap years

    elif season == "Yala":
        # Most recent Yala window (May–Sep).
        if 5 <= m <= 9:                      # May–Sep: Yala in progress
            start = _date(y, 5, 1)
            end   = yesterday
        elif m >= 10:                        # Oct–Dec: Yala just ended this year
            start = _date(y, 5, 1)
            end   = _date(y, 9, 30)
        else:                                # Jan–Apr: use previous year's Yala
            start = _date(y - 1, 5, 1)
            end   = _date(y - 1, 9, 30)

    elif season == "Year-round":
        start = _date(y, 1, 1)
        end   = yesterday

    else:
        # Auto-detect from calendar date (existing behaviour).
        if m in (10, 11, 12):
            start  = _date(y, 10, 1)
            season = "Maha"
        elif m in (1, 2):
            start  = _date(y - 1, 10, 1)
            season = "Maha"
        elif m in (5, 6, 7, 8, 9):
            start  = _date(y, 5, 1)
            season = "Yala"
        else:
            start  = _date(y, 1, 1)
            season = "Year-round"
        end = yesterday

    # Clamp: never request future dates; always at least 1 day of data
    end = min(end, yesterday)
    if end < start:
        end = start

    return season, start.isoformat(), end.isoformat()
