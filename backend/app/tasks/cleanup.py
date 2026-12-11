"""The worker's nightly clean-up. Importing this needs DATABASE_URL."""

import logging

from app import models  # noqa: F401 — relationships need every model registered
from app.core.celery_app import celery_app
from app.db.database import SessionLocal
from app.services import cleanup

logger = logging.getLogger(__name__)


@celery_app.task(name="accounts.cleanup")
def run_cleanup() -> dict[str, int]:
    with SessionLocal() as db:
        done = cleanup.run(db)
    logger.info("Clean-up: %s", done)
    return done
