"""The worker's order jobs. Importing this needs DATABASE_URL."""

import logging

from app import models  # noqa: F401 — relationships need every model registered
from app.core.celery_app import celery_app
from app.db.database import SessionLocal
from app.services.marketplace_service import expire_stale_pending_orders

logger = logging.getLogger(__name__)


@celery_app.task(name="orders.expire_stale")
def expire_stale_orders() -> dict[str, int]:
    with SessionLocal() as db:
        expired = expire_stale_pending_orders(db)
    logger.info("Expired %d stale order(s)", expired)
    return {"expired": expired}
