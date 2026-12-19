"""Is the scheduler alive? Answered from the `job_runs` table the worker writes.

`orders.expire_stale` is due every hour, so a run that started in the last two
hours proves the scheduler (beat), Redis and a worker slot all work. Used by
`/health/jobs` (for an outside uptime check) and by the beat container's
healthcheck:  python -m app.services.job_health

Only the hourly job is watched: the daily and weekly ones are silent for hours
on purpose. Only this module's own imports are needed, so the beat container can
run it without the web app's settings.
"""

import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.db.database import SessionLocal
from app.models.job_run import JobRun

WATCHED_JOB = "orders.expire_stale"
MAX_SILENCE = timedelta(hours=2)


def last_started(db) -> datetime | None:
    started = db.scalar(select(JobRun.started_at).where(JobRun.job == WATCHED_JOB))
    if started is not None and started.tzinfo is None:  # SQLite drops the zone
        started = started.replace(tzinfo=timezone.utc)
    return started


def is_fresh(db, now: datetime | None = None) -> bool:
    """Started, whether or not it succeeded: a failing job still shows beat is alive
    (the admin Jobs page and the job_succeeded metric report failures)."""
    started = last_started(db)
    now = now or datetime.now(timezone.utc)
    return started is not None and now - started <= MAX_SILENCE


def check() -> bool:
    """Opens its own session; raises when the database cannot be reached."""
    with SessionLocal() as db:
        return is_fresh(db)


def main() -> int:
    try:
        fresh = check()
    except Exception as exc:  # the class name only: the message can hold the connection string
        print(f"jobs: cannot read job_runs ({type(exc).__name__})")
        return 1
    print("jobs: ok" if fresh else "jobs: stale, no run of the hourly job in 2 hours")
    return 0 if fresh else 1


if __name__ == "__main__":
    sys.exit(main())
