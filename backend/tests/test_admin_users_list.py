"""
Audit phase 5 (M3): the admin user list must survive one bad row, page and filter in
SQL, and a malformed ADMIN_EMAIL must stop start-up instead of making that bad row.
Run with: pytest backend/tests/test_admin_users_list.py -v  (also on PostgreSQL)
"""

import logging

import pytest
from sqlalchemy import event

from app.models.user import User, UserRole
from app.services.auth import ensure_admin_user, hash_password
from tests.db import TestingSessionLocal, engine
from tests.test_security_fixes import (  # noqa: F401 — _isolated_app is a fixture
    _h,
    _isolated_app,
    _login_new,
    client,
)

# The same kind of address start-up used to accept: reserved, so UserRead refuses it.
BAD_EMAIL = "broken-row@smartagri.test"


def _add_user(email, role=UserRole.TRADER, roles=None, name="Row"):
    with TestingSessionLocal() as db:
        user = User(
            full_name=name,
            email=email,
            hashed_password=hash_password("Throwaway-Pass-1"),  # allow-secret: test value
            role=role,
            roles=roles or [role.value],
            is_verified=True,
        )
        db.add(user)
        db.commit()
        return user.id


def test_one_bad_row_does_not_break_the_whole_list(caplog):
    admin = _login_new(UserRole.ADMIN)
    good = _login_new(UserRole.TRADER)
    bad_id = _add_user(BAD_EMAIL)
    try:
        with caplog.at_level(logging.WARNING):
            r = client.get("/api/admin/users", headers=_h(admin))
    finally:
        # The tests of this module share one database: leave no bad row for the next.
        with TestingSessionLocal() as db:
            db.query(User).filter(User.id == bad_id).delete()
            db.commit()
    assert r.status_code == 200, r.text
    ids = [row["id"] for row in r.json()]
    assert good["user"]["id"] in ids
    assert bad_id not in ids
    assert any(str(bad_id) in rec.getMessage() for rec in caplog.records), (
        "the skipped row is logged with its id"
    )


def test_role_filter_and_paging_are_done_by_the_database():
    admin = _login_new(UserRole.ADMIN)
    owners = [_add_user(f"o{i}@list-smartagri.com", UserRole.LAND_OWNER) for i in range(3)]
    traders = [_add_user(f"t{i}@list-smartagri.com", UserRole.TRADER) for i in range(3)]
    # A dual-role account whose primary role is Land Owner still counts as a Trader.
    dual = _add_user(
        "dual@list-smartagri.com", UserRole.LAND_OWNER, ["Land Owner", "Trader"], name="Dual"
    )

    seen = []

    def spy(conn, cursor, statement, *args):
        seen.append(statement)

    event.listen(engine, "before_cursor_execute", spy)
    try:
        everything = client.get("/api/admin/users?role=Trader&limit=500", headers=_h(admin)).json()
        seen.clear()
        page = client.get("/api/admin/users?role=Trader&limit=2&offset=1", headers=_h(admin))
    finally:
        event.remove(engine, "before_cursor_execute", spy)

    wanted = {*traders, dual}
    assert {u["id"] for u in everything} >= wanted
    assert not {u["id"] for u in everything} & set(owners)
    assert page.status_code == 200
    # Newest first, so the page is the 2nd and 3rd newest of the filtered list.
    assert [u["id"] for u in page.json()] == [u["id"] for u in everything][1:3]
    selects = [s for s in seen if "FROM users" in s and "ORDER BY users.created_at" in s]
    assert selects and all("LIMIT" in s.upper() for s in selects), (
        "the user rows are paged in SQL, not sliced in Python:\n" + "\n".join(selects)
    )


def test_a_malformed_admin_email_stops_start_up(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@smartagri.test")
    monkeypatch.setenv("ADMIN_PASSWORD", "Throwaway-Pass-1")  # allow-secret: test value
    with TestingSessionLocal() as db:
        with pytest.raises(RuntimeError, match="ADMIN_EMAIL"):
            ensure_admin_user(db)
        assert db.query(User).filter(User.email == "admin@smartagri.test").count() == 0, (
            "no account was created for the bad address"
        )


def test_a_valid_admin_email_still_creates_the_admin(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "first-admin@list-smartagri.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "Throwaway-Pass-1")  # allow-secret: test value
    with TestingSessionLocal() as db:
        admin = ensure_admin_user(db)
        assert admin.role == UserRole.ADMIN and admin.is_verified


def test_the_api_reports_the_same_version_as_the_docs():
    # The API title page said 0.1.0 while the README and changelog say 3.0.0.
    from pathlib import Path

    from app.main import app

    readme = (Path(__file__).resolve().parents[2] / "README.md").read_text(encoding="utf8")
    assert f"**Version {app.version}**" in readme
