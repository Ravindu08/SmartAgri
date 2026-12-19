"""The Celery app. Redis is optional: without REDIS_URL nothing is ever published
and the web process does the work itself (see app/services/email_queue.py).

Worker:     celery -A app.core.celery_app:celery_app worker --concurrency 2
Scheduler:  celery -A app.core.celery_app:celery_app beat --schedule <file>

The production compose runs these as two services (worker, beat); the development
compose still runs the scheduler inside its worker (-B). Run exactly one scheduler:
a second one would start every job twice. More workers need no flag.
"""

import os

from celery import Celery, signals
from celery.schedules import crontab

from app.core.observability import init_error_tracking, log_formatter

celery_app = Celery(
    "smartagri",
    broker=os.getenv("REDIS_URL") or "redis://127.0.0.1:6381/0",
    include=[
        "app.tasks.email",
        "app.tasks.orders",
        "app.tasks.cleanup",
        "app.tasks.alerts",
        "app.tasks.job_log",
        # Not a task: the hooks that tell open pages what a job changed.
        "app.services.live_events",
    ],
)
celery_app.conf.update(
    # Nobody reads results, and arguments hold codes and reset links.
    task_ignore_result=True,
    task_default_queue="smartagri",
    broker_connection_retry_on_startup=True,
    # Named explicitly: a library default of 5 seconds once broke another project.
    broker_transport_options={"socket_connect_timeout": 2, "socket_timeout": 30},
    broker_connection_timeout=2,
    task_publish_retry=False,
    timezone="Asia/Colombo",
    beat_schedule={
        "expire-stale-orders": {
            "task": "orders.expire_stale",
            "schedule": crontab(minute=5),
            # A run that waited this long is replaced by the next one.
            "options": {"expires": 50 * 60},
        },
        "nightly-cleanup": {
            "task": "accounts.cleanup",
            "schedule": crontab(hour=2, minute=30),
            "options": {"expires": 12 * 60 * 60},
        },
        # Times are Asia/Colombo (timezone above).
        "weather-alerts": {
            "task": "alerts.weather",
            "schedule": crontab(hour=5, minute=30),
            "options": {"expires": 6 * 60 * 60},
        },
        "storm-alerts": {
            "task": "alerts.storm",
            "schedule": crontab(minute=20),
            "options": {"expires": 50 * 60},
        },
        "expiring-orders": {
            "task": "alerts.expiring_orders",
            "schedule": crontab(minute="*/15"),
            "options": {"expires": 14 * 60},
        },
        "task-reminders": {
            "task": "alerts.task_reminders",
            "schedule": crontab(hour=18, minute=0),
            "options": {"expires": 5 * 60 * 60},
        },
        "trader-digest": {
            "task": "alerts.trader_digest",
            "schedule": crontab(hour=7, minute=0, day_of_week=1),
            "options": {"expires": 12 * 60 * 60},
        },
    },
)


# Only a running worker emits these, so importing this module in the web changes nothing.
@signals.celeryd_init.connect
def _track_worker_errors(**_) -> None:
    init_error_tracking("worker")


@signals.after_setup_logger.connect
@signals.after_setup_task_logger.connect
def _worker_log_format(logger=None, **_) -> None:
    """Celery keeps its own setup and levels; only the shape of each line changes."""
    for handler in logger.handlers:
        handler.setFormatter(log_formatter())
