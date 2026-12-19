"""Send an e-mail after the response: through the Celery worker when REDIS_URL is
set (with retries), otherwise in this process, as before.

Everything happens in a background task, so a request never waits for Redis or SMTP,
and takes the same time whether or not the address belongs to an account.
"""

import logging
import os
from collections.abc import Callable

from fastapi import BackgroundTasks

from app.core.celery_app import celery_app
from app.services.email import send_quietly

logger = logging.getLogger(__name__)

# A queued mail older than the code or link inside it is not worth sending.
_EXPIRES_SECONDS = {
    "send_verification_email": 10 * 60,
    "send_email_change_email": 10 * 60,
    "send_password_reset_email": 60 * 60,
}


def queue_email(background_tasks: BackgroundTasks, send_func: Callable, *args) -> None:
    background_tasks.add_task(dispatch_email, send_func, *args)


def dispatch_email(send_func: Callable, *args) -> None:
    """Queue now, or send in this process. For code with no request, like the jobs."""
    if os.getenv("REDIS_URL"):
        try:
            celery_app.send_task(
                "email.send",
                args=[send_func.__name__, list(args)],
                argsrepr="(hidden)",  # keeps codes and links out of worker logs
                expires=_EXPIRES_SECONDS.get(send_func.__name__),
                retry=False,
            )
            return
        except Exception:
            logger.warning("Redis unreachable; sending the e-mail directly", exc_info=True)
    send_quietly(send_func, *args)
