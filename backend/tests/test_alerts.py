"""
Weather alerts, order warnings, task reminders and the traders' weekly summary:
who is told, by which channel, and only once.
"""

import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.celery_app import celery_app
from app.core.deps import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.cultivation import CultivationSession, CultivationTask
from app.models.farm import Farm
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceListingStatus,
    MarketplaceOrder,
)
from app.models.notification import Notification
from app.models.user import User, UserRole
from app.services import alerts, notify
from app.services.email import send_alert_email
from app.tasks.email import SENDERS
from app.utils import names
from tests.db import TestingSessionLocal

TODAY = date(2027, 3, 10)
# Only this district gets the weather under test: other tests leave farms elsewhere.
HERE = "Mullaitivu"


@pytest.fixture
def mails(monkeypatch):
    """Every e-mail the jobs hand over, as (address, kind, params, language)."""
    sent = []
    monkeypatch.setattr(
        notify,
        "dispatch_email",
        lambda func, to, name, kind, params, lang: sent.append((to, kind, params, lang)),
    )
    return sent


def _user(db, **fields) -> User:
    values = {
        "full_name": "Alert Tester",
        "email": f"alert-{uuid4().hex}@alerts-smartagri.com",
        "hashed_password": "x",  # allow-secret
        "role": UserRole.LAND_OWNER,
        "is_verified": True,
    }
    user = User(**{**values, **fields})
    db.add(user)
    db.commit()
    return user


def _farm(db, user: User, district: str = HERE) -> None:
    db.add(
        Farm(
            farm_name="F",
            location="L",
            district=district,
            farm_size=1,
            soil_type="Loam",
            season="Maha",
            owner_id=user.id,
        )
    )
    db.commit()


def _bells(db, user: User) -> list[str]:
    db.expire_all()
    query = select(Notification.title).where(Notification.user_id == user.id)
    return sorted(db.execute(query).scalars())


def _mails_to(mails, user: User) -> list[str]:
    return [kind for to, kind, _, _ in mails if to == user.email]


def _weather(on: date = TODAY, **days) -> dict:
    """Mild weather for the past weeks and tomorrow; `days` overrides by offset."""
    figures = {on + timedelta(days=n): [2.0, 30.0, 70.0] for n in range(-60, 2)}
    for key, value in days.items():
        offset = {"today": 0, "tomorrow": 1}[key]
        figures[on + timedelta(days=offset)] = value
    return figures


EVERYTHING = {
    **_weather(today=[0.0, 36.0, 90.0], tomorrow=[45.0, 30.0, 88.0]),
    **{TODAY - timedelta(days=n): [0.0, 30.0, 70.0] for n in range(1, 15)},
}


def _fake_daily(monkeypatch, here: dict, today: date = TODAY) -> None:
    monkeypatch.setattr(
        alerts, "fetch_daily", lambda district: here if district == HERE else _weather(today)
    )


def _kinds(weather: dict, today: date = TODAY) -> list[str]:
    return [kind for kind, *_ in alerts._daily_alerts(weather, today)]


# ── The weather rules ───────────────────────────────────────────────────────


def test_each_weather_rule_fires_at_its_limit_and_not_below_it():
    assert _kinds(_weather()) == []
    assert _kinds(_weather(tomorrow=[30.0, 30.0, 70.0])) == ["rain"]
    assert _kinds(_weather(tomorrow=[29.9, 30.0, 70.0])) == []
    assert _kinds(_weather(today=[2.0, 35.0, 70.0])) == ["heat"]
    assert _kinds(_weather(today=[2.0, 34.9, 70.0])) == []
    both = _weather(today=[2.0, 30.0, 85.0], tomorrow=[2.0, 30.0, 85.0])
    assert _kinds(both) == ["blight"]
    assert _kinds(_weather(today=[2.0, 30.0, 85.0])) == []
    dry = _weather()
    for n in range(1, 15):
        dry[TODAY - timedelta(days=n)] = [0.35, 30.0, 70.0]  # 4.9 mm in all
    assert _kinds(dry) == ["dry"]
    dry[TODAY - timedelta(days=1)] = [0.5, 30.0, 70.0]  # 5.05 mm
    assert _kinds(dry) == []


def test_a_figure_the_service_did_not_send_raises_nothing():
    blank = {day: [None, None, None] for day in _weather()}
    assert _kinds(blank) == []
    assert _kinds({}) == []


def test_only_heavy_rain_is_also_emailed_and_a_second_run_sends_nothing(monkeypatch, mails):
    _fake_daily(monkeypatch, EVERYTHING)
    with TestingSessionLocal() as db:
        owner, quiet = _user(db, language="ta"), _user(db, email_alerts=False)
        for user in (owner, quiet):
            _farm(db, user)
            _farm(db, user)  # two farms in one district are still one message
        alerts.send_daily_weather_alerts(db, TODAY)
        alerts.send_daily_weather_alerts(db, TODAY)
        expected = [
            f"Blight risk — {HERE}",
            f"Dry spell — {HERE}",
            f"Heavy rain tomorrow — {HERE}",
            f"Very hot weather — {HERE}",
        ]
        assert _bells(db, owner) == _bells(db, quiet) == expected
        assert [m for m in mails if m[0] == owner.email] == [
            (owner.email, "rain", {"district": HERE, "mm": "45"}, "ta")
        ]
        assert _mails_to(mails, quiet) == []


def test_a_spell_is_told_once_and_blight_at_most_weekly(monkeypatch, mails):
    with TestingSessionLocal() as db:
        owner = _user(db)
        _farm(db, owner)

        def run(today: date, hot: tuple, humid: bool) -> list[str]:
            weather = _weather(today)
            for offset in hot:
                weather[today + timedelta(days=offset)] = [2.0, 36.0, 70.0]
            if humid:
                for offset in (0, 1):
                    day = today + timedelta(days=offset)
                    weather[day] = [2.0, weather[day][1], 90.0]
            _fake_daily(monkeypatch, weather, today)
            before = len(_bells(db, owner))
            alerts.send_daily_weather_alerts(db, today)
            return len(_bells(db, owner)) - before

        assert run(TODAY, (0,), True) == 2
        assert run(TODAY + timedelta(days=1), (-1, 0), True) == 0  # same spell, same week
        assert run(TODAY + timedelta(days=3), (0,), False) == 1  # a new hot spell
        assert run(TODAY + timedelta(days=6), (), True) == 0
        assert run(TODAY + timedelta(days=7), (), True) == 1  # a week after the first


def test_people_who_should_hear_nothing(monkeypatch, mails):
    _fake_daily(monkeypatch, EVERYTHING)
    now = datetime.now(timezone.utc)
    with TestingSessionLocal() as db:
        silent = [
            _user(db, is_suspended=True),
            _user(db, is_verified=False),
            _user(db, deletion_requested_at=now),
            _user(db, deleted_at=now),
        ]
        for user in silent:
            _farm(db, user)
        elsewhere = _user(db)
        _farm(db, elsewhere, "Not a district")
        alerts.send_daily_weather_alerts(db, TODAY)
        assert [_bells(db, user) for user in [*silent, elsewhere]] == [[]] * 5


def test_one_district_without_weather_does_not_stop_the_others(monkeypatch, mails):
    def fetch(district):
        if district == "Ampara":  # sorted first, so it fails before the others
            raise httpx.ConnectError("down")
        return EVERYTHING

    monkeypatch.setattr(alerts, "fetch_daily", fetch)
    with TestingSessionLocal() as db:
        unlucky, lucky = _user(db), _user(db)
        _farm(db, unlucky, "Ampara")
        _farm(db, lucky)
        alerts.send_daily_weather_alerts(db, TODAY)
        assert _bells(db, unlucky) == []
        assert len(_bells(db, lucky)) == 4


@pytest.mark.parametrize(
    ("hours", "warned"),
    [
        ([8.0, 8.0, 4.0, 0, 0, 0], True),
        ([0, 0, 0, 20.0, 0, 0], True),
        ([8.0, 8.0, 3.9, 0, 0, 0], False),
        ([7.0, 6.0, 6.0, 7.0, 0, 0], False),  # 26 mm, but never 20 in three hours
        ([], False),
    ],
)
def test_heavy_rain_within_hours_is_in_the_bell_only(monkeypatch, mails, hours, warned):
    monkeypatch.setattr(
        alerts, "fetch_hourly_rain", lambda district: hours if district == HERE else []
    )
    with TestingSessionLocal() as db:
        owner = _user(db)
        _farm(db, owner)
        alerts.send_storm_alerts(db, TODAY)
        alerts.send_storm_alerts(db, TODAY)
        assert _bells(db, owner) == ([f"Heavy rain within hours — {HERE}"] if warned else [])
        assert _mails_to(mails, owner) == []


def test_the_request_asks_for_the_weeks_before(monkeypatch):
    asked = []

    def get(url, params, **kwargs):
        asked.append(params)
        daily = {
            "time": ["2027-03-10"],
            "precipitation_sum": [1.5],
            "temperature_2m_max": [None],
            "relative_humidity_2m_mean": [80],
        }
        hourly = {"precipitation": [None, 2.0]}
        return httpx.Response(
            200, json={"daily": daily, "hourly": hourly}, request=httpx.Request("GET", url)
        )

    monkeypatch.setattr(alerts.httpx, "get", get)
    assert alerts.fetch_daily("Kandy") == {TODAY: [1.5, None, 80]}
    assert alerts.fetch_hourly_rain("Kandy") == [0.0, 2.0]
    assert asked[0]["past_days"] == 92 and asked[0]["forecast_days"] == 2
    assert asked[1]["forecast_hours"] == 6


# ── Orders ──────────────────────────────────────────────────────────────────


def _order(db, seller, buyer, age_days: float, category="Vegetables", **fields):
    listing = MarketplaceListing(
        owner_id=seller.id,
        crop_name="Chilli",
        crop_type=category,
        quantity=5,
        price_per_unit=100,
        created_at=datetime.now(timezone.utc) - timedelta(days=age_days),
    )
    db.add(listing)
    db.flush()
    order = MarketplaceOrder(
        listing_id=listing.id,
        seller_id=seller.id,
        buyer_id=buyer.id,
        requested_quantity=1,
        created_at=datetime.now(timezone.utc) - timedelta(days=age_days),
        **fields,
    )
    db.add(order)
    db.commit()
    return order


def test_whoever_must_answer_is_warned_in_the_last_day_only(mails):
    with TestingSessionLocal() as db:
        seller, buyer = _user(db), _user(db, role=UserRole.TRADER)
        _order(db, seller, buyer, 6.5)
        _order(db, seller, buyer, 5.5)  # two days left
        _order(db, seller, buyer, 7.5)  # already due to be cancelled
        alerts.warn_expiring_orders(db)
        alerts.warn_expiring_orders(db)
        assert _bells(db, seller) == ["Order expiring soon — Chilli"]
        assert _bells(db, buyer) == []
        assert _mails_to(mails, seller) == ["expiring"]

        # A counter-offer waits for the buyer, who has the e-mail switched off.
        seller2, buyer2 = _user(db), _user(db, email_alerts=False)
        _order(db, seller2, buyer2, 6.5, counter_offer_price=90)
        alerts.warn_expiring_orders(db)
        assert _bells(db, buyer2) == ["Order expiring soon — Chilli"]
        assert _bells(db, seller2) == [] and _mails_to(mails, buyer2) == []


# ── Reminders ───────────────────────────────────────────────────────────────


def _tasks(db, user_id: str, *tasks: tuple, crop="Okra", status="active") -> None:
    session = CultivationSession(
        user_id=user_id, crop=crop, planting_date="2027-03-01", status=status
    )
    db.add(session)
    db.flush()
    for days_ahead, state in tasks:
        db.add(
            CultivationTask(
                id=uuid4().hex,
                session_id=session.id,
                type="water",
                title="Water",
                day=1,
                scheduled_date=(TODAY + timedelta(days=days_ahead)).isoformat(),
                stage_id="s",
                stage_name="S",
                status=state,
            )
        )
    db.commit()


def test_reminders_count_tomorrows_pending_tasks_by_crop(mails):
    with TestingSessionLocal() as db:
        owner, quiet, idle = _user(db), _user(db, email_alerts=False), _user(db)
        mine = str(owner.id)
        _tasks(
            db, mine, (1, "pending"), (1, "pending"), (1, "done"), (0, "pending"), (2, "pending")
        )
        _tasks(db, mine, (1, "pending"), crop="Carrot")
        _tasks(db, mine, (1, "pending"), crop="Maize", status="completed")
        _tasks(db, str(quiet.id), (1, "pending"))
        _tasks(db, str(idle.id), (3, "pending"))
        _tasks(db, "test-user-ml", (1, "pending"))  # an old row that is nobody's number
        alerts.send_task_reminders(db, TODAY)
        alerts.send_task_reminders(db, TODAY)
        got = [params for to, _, params, _ in mails if to == owner.email]
        assert got == [{"date": "2027-03-11", "tasks": [("Carrot", 1), ("Okra", 2)]}]
        assert _mails_to(mails, quiet) == _mails_to(mails, idle) == []
        assert _bells(db, owner) == []  # e-mail only


# ── The traders' weekly summary ─────────────────────────────────────────────


def test_the_summary_has_new_visible_listings_in_categories_bought_before(mails):
    tag = uuid4().hex[:8]
    category, now = f"Spices-{tag}", datetime.now(timezone.utc)
    with TestingSessionLocal() as db:
        seller, hidden = _user(db), _user(db, is_suspended=True)
        trader = _user(db, role=UserRole.VISITOR, roles=["Trader"])
        stranger = _user(db, role=UserRole.TRADER)
        _order(db, seller, trader, 30, category=category)
        _order(db, seller, trader, 30, category="General")

        def listing(name, owner, kind=category, age=1, **fields):
            db.add(
                MarketplaceListing(
                    owner_id=owner.id,
                    crop_name=f"{name}-{tag}",
                    crop_type=kind,
                    quantity=1,
                    price_per_unit=1,
                    created_at=now - timedelta(days=age),
                    **fields,
                )
            )

        listing("new", seller, category.upper())
        listing("old", seller, age=8)
        listing("own", trader)
        listing("suspended", hidden)
        listing("sold", seller, status=MarketplaceListingStatus.SOLD)
        listing("general", seller, "General")
        listing("other", seller, "Fruits-" + tag)
        db.commit()

        alerts.send_trader_digests(db, now)
        alerts.send_trader_digests(db, now)
        assert _bells(db, trader) == ["New listings this week"]
        got = [params for to, _, params, _ in mails if to == trader.email]
        assert got == [{"count": 1, "items": [[f"new-{tag}", ""]]}]
        assert _bells(db, stranger) == [] and _bells(db, seller) == []


# ── The switch, the e-mails and the names ───────────────────────────────────


def test_the_switch_is_saved_on_the_account(monkeypatch):
    def test_db():
        with TestingSessionLocal() as session:
            yield session

    # Run alone, nothing else has pointed the app at the test database.
    monkeypatch.setitem(app.dependency_overrides, get_db, test_db)
    with TestingSessionLocal() as db:
        user = _user(db)
        token = create_access_token({"sub": str(user.id), "ver": user.token_version})
        headers = {"Authorization": f"Bearer {token}"}
        with TestClient(app) as client:
            assert client.get("/auth/me", headers=headers).json()["email_alerts"] is True
            off = client.put("/auth/me/email-alerts", json={"email_alerts": False}, headers=headers)
            assert off.status_code == 200 and off.json()["email_alerts"] is False
            assert client.put("/auth/me/email-alerts", json={}, headers=headers).status_code == 422
            assert (
                client.put("/auth/me/email-alerts", json={"email_alerts": True}).status_code == 401
            )
        db.expire_all()
        assert db.get(User, user.id).email_alerts is False


@pytest.mark.parametrize("lang", ["en", "si", "ta"])
def test_every_alert_email_is_written_in_the_users_language(monkeypatch, lang):
    written = []
    monkeypatch.setattr(
        "app.services.email._send", lambda to, subject, html: written.append((subject, html))
    )
    risky = "<b>Chilli</b>"
    for kind, params in (
        ("rain", {"district": "Kandy", "mm": "45"}),
        ("expiring", {"item": risky, "link": "/trader/orders"}),
        ("reminder", {"date": "2027-03-11", "tasks": [["Okra", 2]]}),
        ("digest", {"count": 1, "items": [[risky, "Dambulla"]]}),
    ):
        send_alert_email("a@x.test", "Name", kind, params, lang)
        subject, html = written[-1]
        assert subject and "{" not in subject and "{district}" not in html
        assert "<b>" not in html
    assert names.district_name("Kandy", lang) in written[0][0]
    assert f"{names.crop_name('Okra', lang)}: 2" in written[2][1]
    assert SENDERS["send_alert_email"] is send_alert_email


def test_crop_and_district_names_match_the_ones_on_screen():
    front = Path(__file__).resolve().parents[2] / "frontend" / "src" / "data"
    for table, source in (
        (names.CROPS, (front / "cropData.js").read_text(encoding="utf-8")),
        (names.DISTRICTS, (front / "translations.js").read_text(encoding="utf-8")),
    ):
        for words in table.values():
            for english, word in words.items():
                # Quoted or bare in the JavaScript object, depending on the name.
                key = rf"""['"]?{re.escape(english)}['"]?:\s*'{re.escape(word)}'"""
                assert re.search(key, source), (english, word)
    from app.utils.districts import DISTRICT_COORDS

    assert set(names.DISTRICTS["si"]) == set(names.DISTRICTS["ta"]) == set(DISTRICT_COORDS)


def test_every_scheduled_job_exists_in_the_worker():
    celery_app.loader.import_default_modules()
    scheduled = {entry["task"] for entry in celery_app.conf.beat_schedule.values()}
    assert (
        {
            "alerts.weather",
            "alerts.storm",
            "alerts.expiring_orders",
            "alerts.task_reminders",
            "alerts.trader_digest",
        }
        <= scheduled
        <= set(celery_app.tasks)
    )
