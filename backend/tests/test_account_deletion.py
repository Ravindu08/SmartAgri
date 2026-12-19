"""
Deleting an account: asking, changing your mind, the nightly clean-up, and what
the other side of finished orders still sees. Run on PostgreSQL too: SQLite
ignores the foreign keys this has to respect.
"""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.cultivation import CultivationSession, CultivationTask
from app.models.farm import Farm
from app.models.marketplace import MarketplaceListing, MarketplaceOrder
from app.models.notification import Notification
from app.models.user import User, UserRole
from app.schemas.marketplace import MarketplaceOrderCreate
from app.services import account_deletion, cleanup
from app.services.marketplace_service import create_order
from app.utils import image_storage
from tests.db import TestingSessionLocal, engine
from tests.test_security_fixes import (  # noqa: F401 — _isolated_app is a fixture
    PASSWORD,
    _h,
    _isolated_app,
    _listing,
    _login_new,
    _order,
    _set_status,
    client,
)


@pytest.fixture(autouse=True)
def uploads(tmp_path, monkeypatch):
    monkeypatch.setattr(image_storage, "UPLOAD_DIR", tmp_path)
    return tmp_path


def _photo(uploads, name: str) -> str:
    (uploads / name).write_bytes(b"x")
    return f"/uploads/{name}"


def _ago(days: int) -> datetime:
    return datetime.now(timezone.utc) - timedelta(days=days)


def _change(user_id: int, **values) -> None:
    with TestingSessionLocal() as db:
        user = db.get(User, user_id)
        for name, value in values.items():
            setattr(user, name, value)
        db.commit()


def _get(model, key):
    with TestingSessionLocal() as db:
        return db.get(model, key)


def _purge() -> int:
    with TestingSessionLocal() as db:
        return account_deletion.purge_due_accounts(db)


def _complete_order(seller, buyer, listing) -> dict:
    order = _order(buyer, listing)
    assert _set_status(seller, order, "Confirmed").status_code == 200
    with TestingSessionLocal() as db:
        row = db.execute(select(MarketplaceOrder)).scalars().all()[-1]
        row.status, row.payment_status = "Completed", "Paid"
        db.commit()
    return order


def test_asking_hides_listings_and_blocks_new_orders_until_kept():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)

    def shown() -> bool:
        rows = client.get("/api/marketplace/listings").json()
        return any(row["id"] == listing["id"] for row in rows)

    def order():
        return client.post(
            "/api/marketplace/orders",
            headers=_h(buyer),
            json={"listing_id": listing["id"], "requested_quantity": 1},
        )

    r = client.delete("/auth/me", headers=_h(seller))
    assert r.status_code == 200, r.text
    asked = r.json()["deletion_scheduled_for"]
    assert not shown() and order().status_code == 400
    # Still signed in, and asking again does not push the date back.
    assert client.delete("/auth/me", headers=_h(seller)).json()["deletion_scheduled_for"] == asked

    assert client.post("/auth/me/keep", headers=_h(seller)).json()["deletion_scheduled_for"] is None
    assert shown() and order().status_code == 201

    other = _listing(_login_new(UserRole.LAND_OWNER))
    quitter = _login_new(UserRole.TRADER)
    assert client.delete("/auth/me", headers=_h(quitter)).status_code == 200
    r = client.post(
        "/api/marketplace/orders",
        headers=_h(quitter),
        json={"listing_id": other["id"], "requested_quantity": 1},
    )
    assert r.status_code == 400 and "set to be deleted" in r.json()["detail"]


def test_nothing_goes_before_the_seven_days_are_over():
    user = _login_new(UserRole.TRADER)
    uid = user["user"]["id"]
    _change(uid, deletion_requested_at=_ago(6))
    assert _purge() == 0 and _get(User, uid) is not None
    _change(uid, deletion_requested_at=_ago(8))
    assert _purge() == 1 and _get(User, uid) is None
    assert _purge() == 0


def test_a_deleted_account_with_orders_stays_readable_to_the_other_side(uploads):
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    uid = seller["user"]["id"]
    sold, unsold = _listing(seller), _listing(seller)
    _complete_order(seller, buyer, sold)
    face, crate, farm_pic, task_pic = (
        _photo(uploads, n) for n in ("face.jpg", "crate.jpg", "farm.jpg", "task.jpg")
    )
    shared = _photo(uploads, "shared.jpg")
    with TestingSessionLocal() as db:
        db.get(User, uid).profile_image = face
        db.get(User, buyer["user"]["id"]).profile_image = shared
        db.query(MarketplaceListing).filter_by(owner_id=uid).filter(
            MarketplaceListing.quantity < 100
        ).update({"image": crate})
        db.query(MarketplaceListing).filter_by(owner_id=uid, quantity=100).update({"image": shared})
        db.add(
            Farm(
                farm_name="F",
                location="Kandy",
                farm_size=1,
                soil_type="loam",
                season="Yala",
                owner_id=uid,
                image_data=farm_pic,
            )
        )
        session = CultivationSession(user_id=uid, crop="Rice", planting_date=date(2026, 1, 1))
        db.add(session)
        db.flush()
        db.add(
            CultivationTask(
                id=f"t-{uid}",
                session_id=session.id,
                type="water",
                title="Water",
                day=1,
                scheduled_date=date(2026, 1, 2),
                stage_id="s",
                stage_name="s",
                photo=task_pic,
            )
        )
        db.commit()
    _change(uid, deletion_requested_at=_ago(8), phone_number="0771234567")

    assert _purge() == 1

    left = _get(User, uid)
    assert (left.full_name, left.phone_number, left.profile_image) == ("Deleted user", None, None)
    assert left.deleted_at and left.email.endswith("@deleted.invalid")
    r = client.post("/auth/login", json={"email": seller["user"]["email"], "password": PASSWORD})
    assert r.status_code == 401
    assert client.get("/auth/me", headers=_h(seller)).status_code == 401

    [order] = client.get("/api/marketplace/orders", headers=_h(buyer)).json()
    assert (order["seller_name"], order["listing_name"], order["status"]) == (
        "Deleted user",
        "Rice",
        "Completed",
    )
    assert client.get(f"/api/marketplace/listings/{unsold['id']}").status_code == 404
    with TestingSessionLocal() as db:
        [kept] = db.execute(
            select(MarketplaceListing).where(MarketplaceListing.owner_id == uid)
        ).scalars()
        assert (kept.status, kept.image) == ("Archived", None)
        assert not db.execute(select(Farm).where(Farm.owner_id == uid)).first()
        assert not db.execute(select(CultivationTask)).first()
    # Everything of theirs is gone from disk; a file someone else uses stays.
    assert sorted(p.name for p in uploads.iterdir()) == ["shared.jpg"]

    admin = _login_new(UserRole.ADMIN)
    assert client.get("/api/admin/users?search=Deleted", headers=_h(admin)).json() == []
    assert client.delete(f"/api/admin/users/{uid}", headers=_h(admin)).status_code == 404


def test_the_admin_is_refused_too_while_an_order_is_open():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    admin = _login_new(UserRole.ADMIN)
    order = _order(buyer, _listing(seller))
    url = f"/api/admin/users/{buyer['user']['id']}"
    r = client.delete(url, headers=_h(admin))
    assert r.status_code == 409 and "open order" in r.json()["detail"]
    assert _set_status(seller, order, "Rejected").status_code == 200
    assert client.delete(url, headers=_h(admin)).status_code == 204


def test_a_due_account_with_an_open_order_is_left_alone():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    _order(buyer, _listing(seller))
    _change(seller["user"]["id"], deletion_requested_at=_ago(8))
    assert _purge() == 0
    assert _get(User, seller["user"]["id"]).deleted_at is None
    _change(seller["user"]["id"], deletion_requested_at=None)


def test_without_a_worker_signing_in_purges_due_accounts():
    gone, other = _login_new(UserRole.TRADER), _login_new(UserRole.TRADER)
    _change(gone["user"]["id"], deletion_requested_at=_ago(8))
    client.post("/auth/login", json={"email": other["user"]["email"], "password": PASSWORD})
    assert _get(User, gone["user"]["id"]) is None


def test_clean_up_removes_only_old_unused_things():
    def user(**values) -> int:
        uid = _login_new(UserRole.TRADER)["user"]["id"]
        _change(uid, **values)
        return uid

    stale = user(is_verified=False, created_at=_ago(8))
    fresh = user(is_verified=False, created_at=_ago(6))
    suspended = user(is_verified=False, created_at=_ago(8), is_suspended=True)
    owner = user(is_verified=False, created_at=_ago(8))
    late = user(reset_token="old", reset_token_expires=_ago(2))
    live = user(reset_token="new", reset_token_expires=_ago(0) + timedelta(hours=1))
    with TestingSessionLocal() as db:
        db.add(
            Farm(
                farm_name="F",
                location="Kandy",
                farm_size=1,
                soil_type="loam",
                season="Yala",
                owner_id=owner,
            )
        )
        for title, age, read in (
            ("read-old", 91, True),
            ("read-new", 89, True),
            ("unread-old", 364, False),
            ("unread-ancient", 366, False),
        ):
            db.add(
                Notification(
                    user_id=live, type="t", title=title, is_read=read, created_at=_ago(age)
                )
            )
        db.commit()
        cleanup.run(db)
        titles = sorted(
            db.execute(select(Notification.title).where(Notification.type == "t")).scalars()
        )

    assert _get(User, stale) is None
    assert all(_get(User, uid) is not None for uid in (fresh, suspended, owner))
    assert _get(User, late).reset_token is None and _get(User, live).reset_token == "new"
    assert titles == ["read-new", "unread-old"]


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="SQLite has no row locks")
def test_an_order_placed_while_the_seller_is_asking_waits_and_is_refused():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)
    wanted = MarketplaceOrderCreate(listing_id=listing["id"], requested_quantity=1)

    def order() -> str:
        with TestingSessionLocal() as db:
            try:
                create_order(db, wanted, buyer["user"]["id"])
            except ValueError as exc:
                return str(exc)
            return "ordered"

    with TestingSessionLocal() as asking, ThreadPoolExecutor(1) as pool:
        user = account_deletion._lock_user(asking, seller["user"]["id"])
        placing = pool.submit(order)
        time.sleep(1)
        assert not placing.done(), "the order did not wait for the account lock"
        user.deletion_requested_at = datetime.now(timezone.utc)
        asking.commit()
        assert placing.result(timeout=10) == "Listing is not available"
