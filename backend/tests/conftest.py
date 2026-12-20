"""
Shared pytest configuration for backend tests.
This file runs before any test module is imported.
"""

import os
import sys
from pathlib import Path

# Ensure backend root is importable as a package
BACKEND_DIR = Path(__file__).parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Patch load_dotenv to a no-op BEFORE any app module imports it.
# This prevents the production .env from overriding our test env vars.
import dotenv as _dotenv

_dotenv.load_dotenv = lambda *a, **kw: None  # type: ignore[assignment]

# Set required env vars for the test session
os.environ["DATABASE_URL"] = "sqlite://"  # in memory: no file is left in the working tree
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-pytest-32chars!!")
os.environ.setdefault("EMAIL_ENABLED", "false")
# Never publish to a developer's Redis: their worker would run the test's jobs.
os.environ.pop("REDIS_URL", None)
# A test run must never report to a real error tracker.
os.environ.pop("SENTRY_DSN", None)
# And if a test does use a Redis, a developer's open pages must not hear it.
os.environ["SMARTAGRI_LIVE_PREFIX"] = "smartagri-test:live:"
os.environ.setdefault("ACCESS_TOKEN_EXPIRE_MINUTES", "60")
os.environ.setdefault("REFRESH_TOKEN_EXPIRE_DAYS", "7")
# Test clients speak http, so the Secure cookie would never be sent back.
os.environ.setdefault("SMARTAGRI_COOKIE_SECURE", "false")

import pytest

# The cultivation tracker requires a logged-in user. ML-service tests have no
# users table, so they run as this fixed id instead of presenting a real token.
ML_TEST_USER = "900001"


def pytest_sessionfinish(session, exitstatus):
    """With FAIL_ON_SKIP=1 (CI), a skipped test fails the run.

    The ML tests skip when the model files are missing, so without this a CI
    run with no models would still look green.
    """
    if os.getenv("FAIL_ON_SKIP") != "1" or exitstatus != 0:
        return
    reporter = session.config.pluginmanager.get_plugin("terminalreporter")
    skipped = len(reporter.stats.get("skipped", [])) if reporter else 0
    if skipped:
        print(f"\nFAIL_ON_SKIP: {skipped} test(s) were skipped, so this run fails.")
        session.exitstatus = pytest.ExitCode.TESTS_FAILED


@pytest.fixture(autouse=True, scope="session")
def _ml_service_runs_as_test_user():
    import ml_service.app as ml

    ml.app.dependency_overrides[ml.current_user_id] = lambda: ML_TEST_USER
    yield


@pytest.fixture(autouse=True, scope="module")
def _fresh_database():
    """Give each test module empty tables, so files never see each other's rows."""
    import app.main  # noqa: F401 — registers every model on Base.metadata
    from app.db.database import Base
    from tests.db import TestingSessionLocal, engine

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    # The fixed user the ML tests run as owns their cultivations, and they now
    # belong to a real row.
    from app.models.user import User, UserRole

    with TestingSessionLocal() as db:
        db.add(
            User(
                id=int(ML_TEST_USER),
                full_name="ML Test User",
                email="ml-test-user@ml-smartagri.com",
                hashed_password="!test",  # allow-secret
                role=UserRole.LAND_OWNER,
                roles=[UserRole.LAND_OWNER.value],
            )
        )
        db.commit()
    yield
