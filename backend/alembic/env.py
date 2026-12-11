import sys
from logging.config import fileConfig
from pathlib import Path

from alembic import context

# pyrefly: ignore [missing-import]
from dotenv import load_dotenv

# pyrefly: ignore [missing-import]
from sqlalchemy import engine_from_config, pool

config = context.config

# The app runs this at startup with its own logging already set up, and says so.
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    # Without the flag, every logger the process already had goes silent.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE_DIR))
load_dotenv(BASE_DIR / ".env")

from app import models  # noqa: F401,E402
from app.db.database import DATABASE_URL, Base  # noqa: E402

# Escape % for configparser interpolation (e.g. URL-encoded chars like %40)
config.set_main_option("sqlalchemy.url", DATABASE_URL.replace("%", "%%"))

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
