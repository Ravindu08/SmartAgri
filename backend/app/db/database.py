import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import declarative_base, sessionmaker

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env", override=True)

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise ValueError("DATABASE_URL is not set in the .env file")


def docker_address(url: str, address: str) -> str:
    """The same development database, seen from inside a container.

    The worker reads backend/.env, which points at the Docker database through
    127.0.0.1:5434. Only that address is replaced: any other database is left
    alone, so a job fails loudly instead of writing to the wrong one.
    """
    parsed = make_url(url)
    if parsed.host not in ("127.0.0.1", "localhost") or parsed.port != 5434:
        return url
    host, _, port = address.partition(":")
    return parsed.set(host=host, port=int(port)).render_as_string(hide_password=False)


if os.getenv("SMARTAGRI_DOCKER_DB"):
    DATABASE_URL = docker_address(DATABASE_URL, os.environ["SMARTAGRI_DOCKER_DB"])

# Render provides postgres:// but SQLAlchemy 2.x requires postgresql://
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

# Name the driver explicitly. pyproject.toml installs psycopg2, but from
# SQLAlchemy 2.1 a bare postgresql:// URL selects psycopg (v3) instead, and
# the app then fails to start with "No module named 'psycopg'".
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)

# Explicit pool settings (SQLAlchemy's defaults are 5 + 10, with no recycling).
# One uvicorn worker serves requests from a thread pool, so allow up to 20
# connections, well under PostgreSQL's default limit of 100. Each value can be
# overridden from the environment.
POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "10"))
MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "10"))
POOL_TIMEOUT_SECONDS = int(os.getenv("DB_POOL_TIMEOUT", "30"))
POOL_RECYCLE_SECONDS = int(os.getenv("DB_POOL_RECYCLE", "1800"))  # before idle cut-offs


def engine_options(url: str) -> dict:
    """Pool settings for create_engine; SQLite (used by some tests) has no pool to size."""
    # hide_parameters: a database error is logged without the values in its statement.
    options: dict = {"pool_pre_ping": True, "hide_parameters": True}
    if not url.startswith("sqlite"):
        options.update(
            connect_args={"connect_timeout": 5},
            pool_size=POOL_SIZE,
            max_overflow=MAX_OVERFLOW,
            pool_timeout=POOL_TIMEOUT_SECONDS,
            pool_recycle=POOL_RECYCLE_SECONDS,
        )
    return options


engine = create_engine(DATABASE_URL, **engine_options(DATABASE_URL))

# Say which database this process uses (never the password), so nobody writes
# to the wrong one: .env overrides the shell, which has caught us out before.
print(
    f"SmartAgri database: {engine.url.host or '-'}:{engine.url.port or '-'}/{engine.url.database}",
    flush=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ping() -> None:
    """Raises when the database cannot be reached. Used by /health."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))


class NulCharacterError(Exception):
    """A text value holds a NUL character, which PostgreSQL cannot store."""


@event.listens_for(Engine, "before_cursor_execute")
def _refuse_nul_characters(conn, cursor, statement, parameters, context, executemany):
    """Checked here so that every field and search is covered; the API answers 422."""
    for row in parameters if executemany else [parameters]:
        values = row.values() if isinstance(row, dict) else row or ()
        if any(isinstance(value, str) and "\x00" in value for value in values):
            raise NulCharacterError
