"""The messages the app sends on its own: weather alerts, order and task
reminders and the traders' weekly summary. Run by app/tasks/alerts.py.

Every job is safe to run twice: app/services/notify.py sends a key once. "Today"
is always the date in Sri Lanka, whatever the server's clock says.
"""

import logging
from collections.abc import Callable, Iterable
from datetime import date, datetime, timedelta, timezone

import httpx
from sqlalchemy import String, cast, select
from sqlalchemy.orm import Session

from app.models.alert import AlertLog
from app.models.cultivation import CultivationSession, CultivationTask
from app.models.farm import Farm
from app.models.marketplace import MarketplaceListing, MarketplaceOrder, MarketplaceOrderStatus
from app.models.user import User, UserRole
from app.services.email import send_alert_email
from app.services.marketplace_service import (
    PENDING_ORDER_MAX_AGE_DAYS,
    orders_link,
    visible_listings,
)
from app.services.notify import Bell, Event, notify
from app.utils.districts import DISTRICT_COORDS

logger = logging.getLogger(__name__)

SRI_LANKA = timezone(timedelta(hours=5, minutes=30))
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

# The limits the owner chose (2026-12-10).
HEAVY_RAIN_MM = 30  # forecast for tomorrow
HOT_C = 35
DRY_DAYS, DRY_MM = 14, 5
HUMID_PERCENT = 85  # daily mean, two days running
BLIGHT_EVERY_DAYS = 7
STORM_MM, STORM_HOURS, STORM_LOOK_AHEAD = 20, 3, 6

# As far back as the forecast service goes, to find where a long spell began.
HISTORY_DAYS = 92
DIGEST_NAMES = 5


def today_in_sri_lanka() -> date:
    return datetime.now(SRI_LANKA).date()


class NoWeatherError(Exception):
    """Not one district's forecast could be fetched."""


def _active() -> tuple:
    """People who should hear from the app at all."""
    return (
        User.is_verified.is_(True),
        User.is_suspended.is_(False),
        User.deletion_requested_at.is_(None),
        User.deleted_at.is_(None),
    )


def _get(district: str, **params) -> dict:
    lat, lon = DISTRICT_COORDS[district]
    response = httpx.get(
        FORECAST_URL,
        params={"latitude": lat, "longitude": lon, "timezone": "Asia/Colombo", **params},
        headers={"User-Agent": "SmartAgri/1.0"},
        timeout=25.0,
    )
    response.raise_for_status()
    return response.json()


def fetch_daily(district: str) -> dict[date, tuple[float | None, float | None, float | None]]:
    """{day: (rain mm, highest °C, mean humidity %)} for the past weeks, today and tomorrow."""
    daily = _get(
        district,
        daily="precipitation_sum,temperature_2m_max,relative_humidity_2m_mean",
        past_days=HISTORY_DAYS,
        forecast_days=2,
    )["daily"]
    return {
        date.fromisoformat(day): values
        for day, *values in zip(
            daily["time"],
            daily["precipitation_sum"],
            daily["temperature_2m_max"],
            daily["relative_humidity_2m_mean"],
            strict=True,
        )
    }


def fetch_hourly_rain(district: str) -> list[float]:
    """Rain forecast for each of the next few hours."""
    hourly = _get(district, hourly="precipitation", forecast_hours=STORM_LOOK_AHEAD)["hourly"]
    return [value or 0.0 for value in hourly["precipitation"]]


def _farm_owners_by_district(db: Session) -> dict[str, list[User]]:
    rows = db.execute(
        select(Farm.district, User)
        .join(User, User.id == Farm.owner_id)
        .where(Farm.district.in_(DISTRICT_COORDS), *_active())
    ).all()
    owners: dict[str, dict[int, User]] = {}
    for district, user in rows:
        owners.setdefault(district, {})[user.id] = user
    return {district: list(users.values()) for district, users in owners.items()}


def _each_district(db: Session, fetch: Callable) -> Iterable[tuple[str, list[User], object]]:
    """One request per district that has farms. A failed one is logged and skipped;
    if every one fails, the job fails, so the Jobs page does not call it a success."""
    districts = sorted(_farm_owners_by_district(db).items())
    failed = 0
    for district, users in districts:
        try:
            weather = fetch(district)
        except (httpx.HTTPError, KeyError, ValueError):
            logger.warning("No weather for %s; its alerts are skipped", district, exc_info=True)
            failed += 1
            continue
        yield district, users, weather
    if districts and failed == len(districts):
        raise NoWeatherError(f"No weather for any of {failed} district(s)")


def _sent_since(db: Session, user_id: int, kind: str, district: str, since: date) -> bool:
    return (
        db.execute(
            select(AlertLog.id)
            .where(
                AlertLog.user_id == user_id,
                AlertLog.key.startswith(f"{kind}:{district}:", autoescape=True),
                AlertLog.day >= since,
            )
            .limit(1)
        ).first()
        is not None
    )


def _spell_start(today: date, holds: Callable[[date], bool]) -> date | None:
    """The first day of the unbroken run that includes today, if today is in one."""
    if not holds(today):
        return None
    start = today
    while holds(start - timedelta(days=1)):
        start -= timedelta(days=1)
    return start


def _daily_alerts(weather: dict, today: date) -> list[tuple[str, date | None, str, str, str]]:
    """The alerts today's figures call for: (kind, quiet since, title, body, e-mail mm).

    "quiet since" is the date from which one earlier alert of that kind is enough.
    A figure the service did not send never raises an alert.
    """

    def value(day: date, index: int) -> float | None:
        return weather.get(day, (None, None, None))[index]

    def hot(day: date) -> bool:
        highest = value(day, 1)
        return highest is not None and highest >= HOT_C

    def dry(day: date) -> bool:
        rain = [value(day - timedelta(days=n), 0) for n in range(1, DRY_DAYS + 1)]
        return None not in rain and sum(rain) < DRY_MM

    found = []
    tomorrow = today + timedelta(days=1)
    rain = value(tomorrow, 0)
    if rain is not None and rain >= HEAVY_RAIN_MM:
        body = f"About {rain:.0f} mm of rain is forecast. Do not apply fertiliser today."
        found.append(("rain", None, "Heavy rain tomorrow", body, f"{rain:.0f}"))
    if start := _spell_start(today, hot):
        body = f"Up to {value(today, 1):.0f}°C is forecast. Water early in the morning or in the evening."
        found.append(("heat", start, "Very hot weather", body, ""))
    if start := _spell_start(today, dry):
        body = f"Less than {DRY_MM} mm of rain in the last {DRY_DAYS} days. Check that your crops have enough water."
        found.append(("dry", start, "Dry spell", body, ""))
    humid = [value(day, 2) for day in (today, tomorrow)]
    if all(h is not None and h >= HUMID_PERCENT for h in humid):
        body = "Very humid days. Check leaves for spots and keep them dry."
        since = today - timedelta(days=BLIGHT_EVERY_DAYS - 1)
        found.append(("blight", since, "Blight risk", body, ""))
    return found


def send_daily_weather_alerts(db: Session, today: date | None = None) -> int:
    today = today or today_in_sri_lanka()
    sent = 0
    for district, users, weather in _each_district(db, fetch_daily):
        for kind, quiet_since, title, body, mm in _daily_alerts(weather, today):
            event = Event(
                key=f"{kind}:{district}:{today.isoformat()}",
                day=today,
                bell=Bell(f"weather_{kind}", f"{title} — {district}", body, "/wx"),
                # Only heavy rain is also e-mailed.
                email=(send_alert_email, ("rain", {"district": district, "mm": mm}))
                if kind == "rain"
                else None,
            )
            for user in users:
                if quiet_since and _sent_since(db, user.id, kind, district, quiet_since):
                    continue
                sent += notify(db, user, event)
    return sent


def send_storm_alerts(db: Session, today: date | None = None) -> int:
    """Heavy rain due within hours. In the bell only, once a day per district."""
    today = today or today_in_sri_lanka()
    sent = 0
    for district, users, rain in _each_district(db, fetch_hourly_rain):
        heaviest = max(sum(rain[i : i + STORM_HOURS]) for i in range(len(rain) or 1))
        if heaviest < STORM_MM:
            continue
        body = f"About {heaviest:.0f} mm in {STORM_HOURS} hours is forecast. Check your drains."
        event = Event(
            key=f"storm:{district}:{today.isoformat()}",
            day=today,
            # "danger" in the type gives it the red styling in the bell.
            bell=Bell("weather_storm_danger", f"Heavy rain within hours — {district}", body, "/wx"),
        )
        for user in users:
            sent += notify(db, user, event)
    return sent


def warn_expiring_orders(db: Session, now: datetime | None = None) -> int:
    """Tell whoever has to answer a Pending order that it is cancelled within a day."""
    now = now or datetime.now(timezone.utc)
    oldest = now - timedelta(days=PENDING_ORDER_MAX_AGE_DAYS)
    orders = (
        db.execute(
            select(MarketplaceOrder).where(
                MarketplaceOrder.status == MarketplaceOrderStatus.PENDING,
                MarketplaceOrder.created_at >= oldest,
                MarketplaceOrder.created_at < oldest + timedelta(days=1),
            )
        )
        .scalars()
        .all()
    )
    sent = 0
    for order in orders:
        # After a counter-offer the order waits for the buyer, otherwise for the seller.
        user_id = order.buyer_id if order.counter_offer_price is not None else order.seller_id
        user = db.execute(select(User).where(User.id == user_id, *_active())).scalar_one_or_none()
        if user is None:
            continue
        item = order.listing_name
        link = orders_link(order, user.id)
        event = Event(
            key=f"expiring:{order.id}",
            day=now.astimezone(SRI_LANKA).date(),
            bell=Bell(
                "order_expiring",
                f"Order expiring soon — {item}",
                "It will be cancelled within a day unless you respond.",
                link,
            ),
            email=(send_alert_email, ("expiring", {"item": item, "link": link})),
        )
        sent += notify(db, user, event)
    return sent


def send_task_reminders(db: Session, today: date | None = None) -> int:
    """E-mail only: the bell already shows upcoming tasks."""
    today = today or today_in_sri_lanka()
    tomorrow = today + timedelta(days=1)
    rows = db.execute(
        select(User.id, CultivationSession.crop)
        .select_from(CultivationTask)
        .join(CultivationSession, CultivationSession.id == CultivationTask.session_id)
        # user_id is a text column, and some old rows hold no user's number at all.
        .join(User, cast(User.id, String) == CultivationSession.user_id)
        .where(
            CultivationTask.scheduled_date == tomorrow.isoformat(),
            CultivationTask.status == "pending",
            CultivationSession.status == "active",
            User.email_alerts.is_(True),
            *_active(),
        )
    ).all()
    tasks: dict[int, dict[str, int]] = {}
    for user_id, crop in rows:
        counts = tasks.setdefault(user_id, {})
        counts[crop] = counts.get(crop, 0) + 1
    sent = 0
    for user_id, counts in tasks.items():
        params = {"date": tomorrow.isoformat(), "tasks": sorted(counts.items())}
        event = Event(
            key=f"reminder:{today.isoformat()}",
            day=today,
            email=(send_alert_email, ("reminder", params)),
        )
        sent += notify(db, db.get(User, user_id), event)
    return sent


def send_trader_digests(db: Session, now: datetime | None = None) -> int:
    """The week's new listings in the categories a trader has ordered from before."""
    now = now or datetime.now(timezone.utc)
    today = now.astimezone(SRI_LANKA).date()
    traders = [
        user
        for user in db.execute(select(User).where(*_active())).scalars()
        if user.role == UserRole.TRADER or UserRole.TRADER.value in (user.roles or [])
    ]
    if not traders:
        return 0
    new_listings = (
        db.execute(
            visible_listings()
            .where(MarketplaceListing.created_at >= now - timedelta(days=7))
            .order_by(MarketplaceListing.created_at.desc())
        )
        .scalars()
        .all()
    )
    sent = 0
    for trader in traders:
        bought = {
            (category or "").strip().lower()
            for category in db.execute(
                select(MarketplaceListing.crop_type)
                .join(MarketplaceOrder, MarketplaceOrder.listing_id == MarketplaceListing.id)
                .where(MarketplaceOrder.buyer_id == trader.id)
            ).scalars()
        } - {"", "general"}  # "General" is what a listing without a category gets
        matches = [
            listing
            for listing in new_listings
            if listing.owner_id != trader.id and (listing.crop_type or "").strip().lower() in bought
        ]
        if not matches:
            continue
        items = [[m.crop_name, m.location or ""] for m in matches[:DIGEST_NAMES]]
        event = Event(
            key=f"digest:{today.isoformat()}",
            day=today,
            bell=Bell(
                "trader_digest",
                "New listings this week",
                f"{len(matches)} new {'listing matches' if len(matches) == 1 else 'listings match'} "
                f"what you buy: {', '.join(i[0] for i in items)}",
                "/marketplace",
            ),
            email=(send_alert_email, ("digest", {"count": len(matches), "items": items})),
        )
        sent += notify(db, trader, event)
    return sent
