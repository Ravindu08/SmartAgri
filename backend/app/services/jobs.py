"""What the scheduled jobs last did, and when they are due again.

The worker writes through record_start and record_finish (app/tasks/job_log.py);
the admin Jobs page reads through overview. The list of jobs and their times is
the beat schedule itself, so a new job appears without any change here.
"""

from datetime import datetime, timedelta, timezone

from celery.schedules import crontab
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.celery_app import celery_app
from app.models.job_run import JobRun
from app.services.alerts import SRI_LANKA

# One job is due every 15 minutes. Silence for longer than two of those, with
# some slack, means the worker or its scheduler has stopped.
QUIET_AFTER = timedelta(minutes=35)


def schedules() -> dict[str, crontab]:
    return {e["task"]: e["schedule"] for e in celery_app.conf.beat_schedule.values()}


def next_run(schedule: crontab, now: datetime) -> datetime:
    """The first time after `now` that the timetable names, on Sri Lanka's clock."""
    today = now.astimezone(SRI_LANKA).date()
    for offset in range(367):
        day = today + timedelta(days=offset)
        if (
            day.month not in schedule.month_of_year
            or day.day not in schedule.day_of_month
            or day.isoweekday() % 7 not in schedule.day_of_week  # 0 is Sunday
        ):
            continue
        for hour in sorted(schedule.hour):
            for minute in sorted(schedule.minute):
                at = datetime(day.year, day.month, day.day, hour, minute, tzinfo=SRI_LANKA)
                if at > now:
                    return at
    raise ValueError(f"No run within a year for {schedule}")


def record_start(db: Session, job: str) -> None:
    run = db.get(JobRun, job) or JobRun(job=job)
    run.started_at = datetime.now(timezone.utc)
    run.finished_at = run.ok = run.counts = run.error = None
    db.add(run)
    db.commit()


def record_finish(db: Session, job: str, result: object, ok: bool) -> None:
    """`result` is what the job returned, or the exception that stopped it."""
    run = db.get(JobRun, job)
    if run is None:  # the start could not be written
        run = JobRun(job=job, started_at=datetime.now(timezone.utc))
        db.add(run)
    run.finished_at = datetime.now(timezone.utc)
    run.ok = ok
    if ok:
        counts = result if isinstance(result, dict) else {}
        run.counts = {k: v for k, v in counts.items() if isinstance(v, int)}
    else:
        run.error = type(result).__name__[:100]
    db.commit()


def _utc(value: datetime | None) -> datetime | None:
    """SQLite hands times back without their zone."""
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def overview(db: Session, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    runs = {run.job: run for run in db.execute(select(JobRun)).scalars()}
    jobs = []
    for name, schedule in schedules().items():
        run = runs.get(name)
        started = _utc(run.started_at) if run else None
        if run is None:
            status = "never"
        elif run.ok is None:
            status = "running" if now - started < QUIET_AFTER else "unfinished"
        else:
            status = "ok" if run.ok else "failed"
        jobs.append(
            {
                "name": name,
                "status": status,
                "last_started": started,
                "last_finished": _utc(run.finished_at) if run else None,
                "counts": run.counts if run else None,
                "error": run.error if run else None,
                "next_run": next_run(schedule, now),
            }
        )
    return {
        "quiet_minutes": int(QUIET_AFTER.total_seconds() // 60),
        "worker_running": any(
            j["last_started"] and now - j["last_started"] < QUIET_AFTER for j in jobs
        ),
        "jobs": jobs,
    }
