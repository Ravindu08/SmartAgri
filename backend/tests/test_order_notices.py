"""
Audit of 2026-12-23: who hears of a change to an order, what a suspension or a deleted
account leaves behind, and two ways round the password rules.
"""

from datetime import datetime, timedelta, timezone
from uuid import UUID

import pytest

from app.models.marketplace import MarketplaceListing, MarketplaceOrder
from app.models.notification import Notification
from app.models.rating import Rating
from app.models.user import User, UserRole
from app.schemas.marketplace import MarketplaceOrderCreate
from app.services import alerts, email
from app.services.auth import generate_reset_token
from app.services.marketplace_service import create_order, expire_stale_pending_orders
from tests.db import TestingSessionLocal
from tests.test_abuse_and_bounds import (  # noqa: F401 — _isolated_app is a fixture
    PASSWORD,
    _h,
    _isolated_app,
    _listing,
    _login_new,
    client,
)


@pytest.fixture
def mails(monkeypatch):
    """Every e-mail sent, as (address, subject)."""
    sent = []
    monkeypatch.delenv("REDIS_URL", raising=False)
    monkeypatch.setattr(email, "_send", lambda to, subject, *a, **kw: sent.append((to, subject)))
    return sent


def _trade(listing_over=None, **order):
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller, **(listing_over or {}))
    r = client.post(
        "/api/marketplace/orders",
        headers=_h(buyer),
        json={"listing_id": listing["id"], "requested_quantity": 40, **order},
    )
    assert r.status_code == 201, r.text
    return seller, buyer, listing, r.json()


def _uid(session) -> int:
    with TestingSessionLocal() as db:
        return db.query(User).filter_by(email=session["email"]).one().id


def _bells(session) -> list[tuple]:
    with TestingSessionLocal() as db:
        rows = db.query(Notification).filter_by(user_id=_uid(session)).order_by(Notification.id)
        return [(n.type, n.title, n.body) for n in rows]


def _new_bells(session, before: list) -> list[str]:
    return [kind for kind, _, _ in _bells(session)[len(before) :]]


def _status(who, order, status, **extra):
    url = f"/api/marketplace/orders/{order['id']}/status"
    return client.put(url, headers=_h(who), json={"status": status, **extra})


def _say(who, order, message, price=None):
    body = {"message": message} | ({"proposed_price": price} if price else {})
    r = client.post(
        f"/api/marketplace/orders/{order['id']}/negotiation", headers=_h(who), json=body
    )
    assert r.status_code == 200, r.text


def _thread(who, order) -> list[dict]:
    url = f"/api/marketplace/orders/{order['id']}/negotiation"
    return client.get(url, headers=_h(who)).json()


def _age(order, days: int) -> None:
    with TestingSessionLocal() as db:
        row = db.get(MarketplaceOrder, UUID(order["id"]))
        row.created_at = datetime.now(timezone.utc) - timedelta(days=days)
        db.commit()


def _order_row(order) -> MarketplaceOrder:
    with TestingSessionLocal() as db:
        return db.get(MarketplaceOrder, UUID(order["id"]))


def _stock(listing) -> float:
    with TestingSessionLocal() as db:
        return float(db.get(MarketplaceListing, UUID(listing["id"])).quantity)


def _admin():
    session = _login_new(UserRole.TRADER)
    with TestingSessionLocal() as db:
        user = db.get(User, _uid(session))
        user.role, user.roles = UserRole.ADMIN, [UserRole.ADMIN.value]
        db.commit()
    return session


def _suspend(session) -> None:
    r = client.patch(
        f"/api/admin/users/{_uid(session)}", headers=_h(_admin()), json={"is_suspended": True}
    )
    assert r.status_code == 200, r.text


# ── Who is told ──────────────────────────────────────────────────────────────


@pytest.mark.parametrize("canceller", ["buyer", "seller"])
def test_cancelling_tells_the_other_side_only(mails, canceller):
    seller, buyer, _, order = _trade()
    if canceller == "seller":  # a seller cancels a confirmed order
        assert _status(seller, order, "Confirmed").status_code == 200
    who, other = (buyer, seller) if canceller == "buyer" else (seller, buyer)
    own, theirs = _bells(who), _bells(other)
    mails.clear()
    assert _status(who, order, "Cancelled").status_code == 200
    assert _new_bells(other, theirs) == ["order_cancelled"]
    assert _new_bells(who, own) == []
    assert [to for to, _ in mails] == [other["email"]]


def test_a_new_price_rings_and_mails_but_a_note_only_rings(mails):
    seller, buyer, _, order = _trade()
    before_seller, before_buyer = _bells(seller), _bells(buyer)
    mails.clear()

    _say(buyer, order, "Can you do 80?", price=80)
    assert _new_bells(seller, before_seller) == ["new_offer"]
    assert [to for to, _ in mails] == [seller["email"]]

    mails.clear()
    _say(seller, order, "Secret words 0771234567")
    assert _new_bells(buyer, before_buyer) == ["order_message"]
    assert mails == []
    assert "0771234567" not in str(_bells(buyer))


def test_a_listing_name_longer_than_a_title_does_not_break_the_order(mails):
    _, buyer, _, order = _trade(listing_over={"crop_name": "R" * 255})
    _say(buyer, order, "Hello")
    assert _status(buyer, order, "Cancelled").status_code == 200


# ── Expiry counts from the last message ──────────────────────────────────────


def test_an_order_still_being_talked_about_is_kept(mails):
    seller, _, _, order = _trade()
    _age(order, 8)
    _say(seller, order, "90?", price=90)
    with TestingSessionLocal() as db:
        expire_stale_pending_orders(db)
    assert _order_row(order).status.value == "Pending"


def test_a_quiet_order_is_cancelled_and_both_sides_are_told(mails):
    seller, buyer, listing, order = _trade(buyer_note="Hello")
    _age(order, 9)
    later = datetime.now(timezone.utc) + timedelta(days=8)  # the note is now old too
    before_seller, before_buyer = _bells(seller), _bells(buyer)
    mails.clear()
    with TestingSessionLocal() as db, pytest.MonkeyPatch.context() as patch:

        class Later(datetime):
            @classmethod
            def now(cls, tz=None):
                return later

        patch.setattr("app.services.marketplace_service.datetime", Later)
        assert expire_stale_pending_orders(db) >= 1
    assert _order_row(order).status.value == "Cancelled"
    assert _stock(listing) == 100
    assert "order_expired" in _new_bells(seller, before_seller)
    assert "order_expired" in _new_bells(buyer, before_buyer)
    assert {seller["email"], buyer["email"]} <= {to for to, _ in mails}


def test_the_warning_counts_from_the_last_message_too(mails):
    seller, buyer, _, order = _trade()
    _age(order, 20)
    _say(buyer, order, "Still there?")

    def warnings() -> int:
        return [kind for kind, _, _ in _bells(seller)].count("order_expiring")

    with TestingSessionLocal() as db:
        alerts.warn_expiring_orders(db)
        assert warnings() == 0  # the message is new: nothing to warn about
        almost = datetime.now(timezone.utc) + timedelta(days=6, hours=12)
        alerts.warn_expiring_orders(db, now=almost)
        alerts.warn_expiring_orders(db, now=almost)
        assert warnings() == 1


# ── Suspension ───────────────────────────────────────────────────────────────


@pytest.mark.parametrize("suspended", ["buyer", "seller"])
def test_suspending_either_side_cancels_the_order_and_frees_the_stock(mails, suspended):
    seller, buyer, listing, order = _trade()
    assert _stock(listing) == 60
    target, other = (buyer, seller) if suspended == "buyer" else (seller, buyer)
    before = _bells(other)
    mails.clear()
    _suspend(target)
    assert _order_row(order).status.value == "Cancelled"
    assert _stock(listing) == 100
    assert _new_bells(other, before) == ["order_cancelled"]
    assert [to for to, _ in mails] == [other["email"]]


def test_a_confirmed_order_is_left_for_the_people_to_settle(mails):
    seller, buyer, listing, order = _trade()
    assert _status(seller, order, "Confirmed").status_code == 200
    _suspend(buyer)
    assert _order_row(order).status.value == "Confirmed"
    assert _stock(listing) == 60


def test_an_order_with_a_suspended_account_cannot_be_confirmed_or_placed(mails):
    seller, buyer, listing, order = _trade()
    with TestingSessionLocal() as db:  # suspended before this rule existed
        db.get(User, _uid(buyer)).is_suspended = True
        db.commit()
    assert _status(seller, order, "Confirmed").status_code == 400
    with TestingSessionLocal() as db, pytest.raises(ValueError, match="suspended"):
        payload = MarketplaceOrderCreate(listing_id=listing["id"], requested_quantity=1)
        create_order(db, payload, buyer_id=_uid(buyer))


# ── A deleted account ────────────────────────────────────────────────────────


def test_deleting_an_account_leaves_no_name_or_typed_words_behind(mails):
    seller, buyer, _, order = _trade(buyer_note="Call me on 0771234567", proposed_price=90)
    _say(seller, order, "The seller's own words")
    assert _status(seller, order, "Confirmed").status_code == 200
    assert (
        client.post(
            f"/api/marketplace/orders/{order['id']}/payment/simulate", headers=_h(buyer), json={}
        ).status_code
        < 300
    )
    assert _status(seller, order, "Delivered").status_code == 200
    assert _status(buyer, order, "Completed").status_code == 200
    r = client.post(
        f"/api/ratings/orders/{order['id']}",
        headers=_h(buyer),
        json={"score": 4, "comment": "Ask for Nimal at the gate"},
    )
    assert r.status_code == 201, r.text
    with TestingSessionLocal() as db:
        old_name = db.get(User, _uid(buyer)).full_name
        # Renamed after ordering: the bells still carry the old name.
        db.get(User, _uid(buyer)).full_name = "Another Name"
        db.commit()
    buyer_id = _uid(buyer)
    assert old_name in str(_bells(seller))

    r = client.delete(f"/api/admin/users/{buyer_id}", headers=_h(_admin()))
    assert r.status_code == 204, r.text

    left = str(_bells(seller))
    assert old_name not in left and "Another Name" not in left
    assert "Nimal" not in left
    assert "Deleted user wants to buy" in left and "Deleted user has paid" in left
    thread = _thread(seller, order)
    assert "0771234567" not in str(thread)
    assert [m["message"] for m in thread] == ["Message removed", "The seller's own words"]
    assert float(thread[0]["proposed_price"]) == 90
    row = _order_row(order)
    assert row.buyer_note is None and row.seller_note == "The seller's own words"
    with TestingSessionLocal() as db:
        rating = db.query(Rating).filter_by(order_id=UUID(order["id"])).one()
        assert (rating.score, rating.comment) == (4, None)


def test_deleting_one_buyer_leaves_the_next_buyers_name(mails):
    seller, first, listing, order = _trade()
    second = _login_new(UserRole.TRADER)
    body = {"listing_id": listing["id"], "requested_quantity": 1}
    r = client.post("/api/marketplace/orders", headers=_h(second), json=body)
    assert r.status_code == 201, r.text
    with TestingSessionLocal() as db:
        kept = db.get(User, _uid(second)).full_name
    assert _status(seller, order, "Rejected").status_code == 200
    r = client.delete(f"/api/admin/users/{_uid(first)}", headers=_h(_admin()))
    assert r.status_code == 204, r.text
    bodies = [body for kind, _, body in _bells(seller) if kind == "order_created"]
    assert bodies[0].startswith("Deleted user wants to buy")
    assert bodies[1].startswith(f"{kept} wants to buy")


# ── Passwords ────────────────────────────────────────────────────────────────


def _register(person, password):
    body = {
        "full_name": "Someone",
        "email": person["email"],
        "password": password,
        "roles": ["Land Owner"],
    }
    return client.post("/auth/register", json=body)


def _login(person, password=PASSWORD):
    return client.post("/auth/login", json={"email": person["email"], "password": password})


def test_wrong_passwords_at_register_lock_the_account(mails):
    person = _login_new(UserRole.TRADER)
    for _ in range(10):
        assert _register(person, "wrong-password").status_code == 409
    assert _login(person).status_code == 401
    assert _register(person, PASSWORD).status_code == 409  # no new role while locked


def test_wrong_passwords_at_sign_in_lock_register_too(mails):
    person = _login_new(UserRole.TRADER)
    for _ in range(10):
        _login(person, "wrong-password")
    assert _register(person, PASSWORD).status_code == 409


def test_a_password_change_ends_an_earlier_reset_link(mails):
    person = _login_new(UserRole.TRADER)
    with TestingSessionLocal() as db:
        token = generate_reset_token(db, db.get(User, _uid(person)))
    r = client.put(
        "/auth/me/password",
        headers=_h(person),
        json={"current_password": PASSWORD, "new_password": "Changed-pass-2026"},
    )
    assert r.status_code == 200, r.text
    r = client.post(
        "/auth/reset-password",
        json={"token": token, "new_password": "Third-pass-2026"},  # allow-secret
    )
    assert r.status_code == 400, r.text
