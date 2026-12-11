"""The startup migration configures logging. It must not switch the app's logs off."""

import logging
from pathlib import Path

from alembic import command
from alembic.config import Config

import app.main  # noqa: F401  creates the app's and the server's loggers

BACKEND = Path(__file__).resolve().parents[1]


def test_running_alembic_leaves_existing_loggers_on():
    loggers = [
        logging.getLogger(n)
        for n in ("app.routers.csp", "app.services.email_queue", "uvicorn.access")
    ]
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    try:
        command.current(config)  # runs alembic/env.py, as the upgrade at startup does
        assert [logger.name for logger in loggers if logger.disabled] == []
    finally:
        # fileConfig replaced the root handlers; put pytest's back.
        root.handlers[:], root.level = handlers, level
        for logger in loggers:
            logger.disabled = False
