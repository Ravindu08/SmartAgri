"""The scheduled jobs and the queue, read when /metrics is asked for.

The worker serves no port; it already writes each job's last run to the database and
its work waits in Redis, so the backend can report both.
"""

import logging
import os

import redis
from prometheus_client.core import GaugeMetricFamily
from prometheus_client.registry import Collector
from sqlalchemy import select

from app.core.celery_app import celery_app
from app.db.database import SessionLocal
from app.models.job_run import JobRun

logger = logging.getLogger(__name__)


class JobCollector(Collector):
    def describe(self):
        return []  # so that registering does not run a query

    def collect(self):
        yield from self._jobs()
        yield from self._queue()

    def _jobs(self):
        duration = GaugeMetricFamily(
            "smartagri_job_duration_seconds", "How long the last run took", labels=["job"]
        )
        succeeded = GaugeMetricFamily(
            "smartagri_job_succeeded", "1 if the last run worked", labels=["job"]
        )
        finished = GaugeMetricFamily(
            "smartagri_job_finished_timestamp_seconds", "When the last run ended", labels=["job"]
        )
        try:
            with SessionLocal() as db:
                runs = db.scalars(select(JobRun)).all()
        except Exception as exc:  # the request metrics must still be readable
            logger.warning("No job metrics: %s", type(exc).__name__)
            return
        for run in runs:
            if run.finished_at is None:
                continue
            duration.add_metric([run.job], (run.finished_at - run.started_at).total_seconds())
            succeeded.add_metric([run.job], 1 if run.ok else 0)
            finished.add_metric([run.job], run.finished_at.timestamp())
        yield from (duration, succeeded, finished)

    def _queue(self):
        url = os.getenv("REDIS_URL")
        if not url:
            return
        try:
            with redis.Redis.from_url(url, socket_connect_timeout=0.5, socket_timeout=0.5) as r:
                waiting = r.llen(celery_app.conf.task_default_queue)
        except redis.RedisError as exc:
            logger.warning("No queue length: %s", type(exc).__name__)
            return
        yield GaugeMetricFamily("smartagri_queue_length", "Jobs waiting in Redis", value=waiting)
