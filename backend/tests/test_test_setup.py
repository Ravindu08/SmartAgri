"""The test run leaves no database file behind."""

import os

from sqlalchemy.engine import make_url


def test_the_app_engine_used_by_tests_is_in_memory():
    # A file URL made every run write backend/test_smartagri.db, which then sat in the working tree.
    url = make_url(os.environ["DATABASE_URL"])
    assert url.get_backend_name() == "sqlite"
    assert url.database in (None, "", ":memory:")
