"""Request counts and timings at /metrics, for the sender that passes them to Grafana.

Off unless SMARTAGRI_METRICS=true. nginx has no route to /metrics, so only the other
containers (and the server itself) can read it.
"""

import os

from fastapi import FastAPI
from prometheus_client import CollectorRegistry
from prometheus_fastapi_instrumentator import Instrumentator


def metrics_enabled() -> bool:
    return os.getenv("SMARTAGRI_METRICS", "").lower() == "true"


def expose_metrics(app: FastAPI, registry: CollectorRegistry | None = None) -> bool:
    if not metrics_enabled():
        return False
    Instrumentator(
        # Labels are route templates only: no ids, file names or guessed addresses.
        should_ignore_untemplated=True,
        excluded_handlers=["^/metrics$", "^/health$"],
        registry=registry,
    ).instrument(app).expose(app, include_in_schema=False)
    return True
