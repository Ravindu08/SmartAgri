"""Notes each scheduled job's start and end for the admin Jobs page.

Listed in the Celery app's `include`, so the worker connects these signals when
it starts. Jobs not on the timetable (the e-mail task) are left out.
"""

import logging

from celery.signals import task_postrun, task_prerun

from app import models  # noqa: F401 — relationships need every model registered
from app.db.database import SessionLocal
from app.services import jobs

logger = logging.getLogger(__name__)


def _record(write, task_name: str, *args) -> None:
    if task_name not in jobs.schedules():
        return
    try:
        with SessionLocal() as db:
            write(db, task_name, *args)
    except Exception:  # the job itself matters more than its history
        logger.warning("Could not record the run of %s", task_name, exc_info=True)


@task_prerun.connect
def started(task=None, **_) -> None:
    _record(jobs.record_start, task.name)


@task_postrun.connect
def finished(task=None, retval=None, state=None, **_) -> None:
    _record(jobs.record_finish, task.name, retval, state == "SUCCESS")
