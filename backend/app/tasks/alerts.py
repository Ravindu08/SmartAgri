"""The worker's alert, reminder and summary jobs. Importing this needs DATABASE_URL."""

import logging
from collections.abc import Callable

from app import models  # noqa: F401 — relationships need every model registered
from app.core.celery_app import celery_app
from app.db.database import SessionLocal
from app.services import alerts

logger = logging.getLogger(__name__)


def _run(job: Callable, what: str) -> dict[str, int]:
    with SessionLocal() as db:
        sent = job(db)
    logger.info("Sent %d %s", sent, what)
    return {"sent": sent}


@celery_app.task(name="alerts.weather")
def weather_alerts() -> dict[str, int]:
    return _run(alerts.send_daily_weather_alerts, "weather alert(s)")


@celery_app.task(name="alerts.storm")
def storm_alerts() -> dict[str, int]:
    return _run(alerts.send_storm_alerts, "heavy-rain warning(s)")


@celery_app.task(name="alerts.expiring_orders")
def expiring_orders() -> dict[str, int]:
    return _run(alerts.warn_expiring_orders, "expiring-order warning(s)")


@celery_app.task(name="alerts.task_reminders")
def task_reminders() -> dict[str, int]:
    return _run(alerts.send_task_reminders, "task reminder(s)")


@celery_app.task(name="alerts.trader_digest")
def trader_digest() -> dict[str, int]:
    return _run(alerts.send_trader_digests, "weekly summary(ies)")
