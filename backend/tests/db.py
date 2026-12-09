"""
The one database every backend test module shares.

Defaults to in-memory SQLite. Set TEST_DATABASE_URL to a PostgreSQL database to
run the same tests there (CI does), which is what exercises the foreign-key
cascades and row locks SQLite ignores. conftest.py empties it between modules.
"""

import os

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")


def refuse_non_test_database(url: str) -> None:
    """Stop before any table is dropped if the URL is not a *_test database.

    conftest.py drops every table between modules, so pointing the tests at a
    real or audit database would wipe it. Only PostgreSQL databases whose name
    ends in "_test" are accepted.
    """
    parsed = make_url(url)
    name = parsed.database or ""
    if not name.endswith("_test"):
        raise RuntimeError(
            f"Refusing to run tests against database {name!r}: the tests drop "
            "every table. Use a database whose name ends in '_test'."
        )


if TEST_DATABASE_URL:
    refuse_non_test_database(TEST_DATABASE_URL)
    # Same driver the app names explicitly (see app/db/database.py).
    engine = create_engine(
        TEST_DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1),
        pool_pre_ping=True,
    )
else:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
