"""
The Low findings of the 2026-12-23 check: NUL characters, a listing marked Sold, deleting
a listing while it is being ordered, two password limits, and an admin archiving.
"""

import time
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID

import pytest

import ml_service.app as ml
from app.models.activity import Feedback
from app.models.marketplace import MarketplaceListing, MarketplaceOrder
from app.models.user import UserRole
from tests.conftest import ML_TEST_USER
from tests.db import TestingSessionLocal, engine
from tests.test_abuse_and_bounds import (  # noqa: F401 — fixtures
    PASSWORD,
    _admin_session,
    _h,
    _isolated_app,
    _listing,
    _login_new,
    client,
    limited,  # noqa: F401
    ml_client,
)
from tests.test_order_notices import _bells, _status, _trade, _uid

# ── 8. NUL characters ────────────────────────────────────────────────────────


@pytest.mark.parametrize("field", ["search", "crop_type", "district"])
def test_a_nul_character_in_a_search_is_refused(field):
    r = client.get("/api/marketplace/listings", params={field: "ri\x00ce"})
    assert r.status_code == 422, r.text


@pytest.mark.parametrize("field", ["crop_name", "unit", "description", "location"])
def test_a_nul_character_in_a_listing_is_refused(field):
    seller = _login_new(UserRole.LAND_OWNER)
    body = {"crop_name": "Rice", "quantity": 1, "unit": "kg", "price_per_unit": 1, field: "a\x00b"}
    r = client.post("/api/marketplace/listings", headers=_h(seller), json=body)
    assert r.status_code == 422, r.text


def test_a_nul_character_is_refused_outside_the_marketplace_and_in_an_order_note():
    person = _login_new(UserRole.TRADER)
    r = client.post(
        "/api/contact/submit-feedback",
        headers=_h(person),
        json={"subject": "a\x00b", "message": "text"},
    )
    assert r.status_code == 422, r.text
    listing = _listing(_login_new(UserRole.LAND_OWNER))
    r = client.post(
        "/api/marketplace/orders",
        headers=_h(person),
        json={"listing_id": listing["id"], "requested_quantity": 1, "buyer_note": "a\x00b"},
    )
    assert r.status_code == 422, r.text


def test_a_nul_character_in_a_cultivation_is_refused():
    person = _login_new(UserRole.LAND_OWNER)
    body = {
        "crop": "Tomato",
        "planting_date": "2026-12-01",
        "district": "Kan\x00dy",
        "user_id": str(_uid(person)),
    }
    ml.app.dependency_overrides[ml.current_user_id] = lambda: body["user_id"]
    try:
        r = ml_client.post("/cultivation", json=body)
    finally:
        ml.app.dependency_overrides[ml.current_user_id] = lambda: ML_TEST_USER
    assert r.status_code == 422, r.text


# ── 9. Why a listing is Sold ─────────────────────────────────────────────────


def _listing_status(listing) -> str:
    with TestingSessionLocal() as db:
        return db.get(MarketplaceListing, UUID(listing["id"])).status.value


def _set_listing(seller, listing, status):
    url = f"/api/marketplace/listings/{listing['id']}"
    r = client.put(url, headers=_h(seller), json={"status": status})
    assert r.status_code == 200, r.text


def test_a_listing_the_seller_marked_sold_stays_sold():
    seller, buyer, listing, order = _trade()
    _set_listing(seller, listing, "Sold")
    assert _status(seller, order, "Rejected").status_code == 200
    assert _listing_status(listing) == "Sold"


def test_a_listing_that_ran_out_goes_back_on_sale():
    seller, _, listing, order = _trade(listing_over={"quantity": 40})
    assert _listing_status(listing) == "Sold"
    assert _status(seller, order, "Rejected").status_code == 200
    assert _listing_status(listing) == "Active"


def test_completing_an_order_does_not_bring_an_archived_listing_back():
    seller, first_buyer, listing, first = _trade(listing_over={"quantity": 80})
    second_buyer = _login_new(UserRole.TRADER)
    r = client.post(
        "/api/marketplace/orders",
        headers=_h(second_buyer),
        json={"listing_id": listing["id"], "requested_quantity": 40},
    )
    second = r.json()
    _set_listing(seller, listing, "Archived")
    for order in (first, second):
        assert _status(seller, order, "Confirmed").status_code == 200
    with TestingSessionLocal() as db:
        db.get(MarketplaceOrder, UUID(first["id"])).payment_status = "Paid"
        db.commit()
    assert _status(seller, first, "Delivered").status_code == 200
    assert _status(first_buyer, first, "Completed").status_code == 200
    assert _status(second_buyer, second, "Cancelled").status_code == 200
    assert _listing_status(listing) == "Archived"


# ── 10. Deleting a listing while it is being ordered ─────────────────────────


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="SQLite has no row locks")
def test_a_delete_waits_for_an_order_being_placed_and_is_refused():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)
    buyer_id, seller_id = _uid(buyer), _uid(seller)

    def delete():
        url = f"/api/marketplace/listings/{listing['id']}"
        return client.delete(url, headers=_h(seller))

    with TestingSessionLocal() as ordering, ThreadPoolExecutor(1) as pool:
        # What create_order holds between taking the lock and committing.
        ordering.get(
            MarketplaceListing, UUID(listing["id"]), with_for_update={"of": MarketplaceListing}
        )
        ordering.add(
            MarketplaceOrder(
                listing_id=UUID(listing["id"]),
                buyer_id=buyer_id,
                seller_id=seller_id,
                requested_quantity=1,
            )
        )
        ordering.flush()
        deleting = pool.submit(delete)
        time.sleep(1)
        ordering.commit()
        r = deleting.result(timeout=30)
    assert r.status_code == 409, r.text
    with TestingSessionLocal() as db:
        assert db.query(MarketplaceOrder).filter_by(listing_id=UUID(listing["id"])).count() == 1


# ── 11. Passwords ────────────────────────────────────────────────────────────


@pytest.mark.usefixtures("limited")
def test_guessing_the_current_password_is_rate_limited():
    person = _login_new(UserRole.TRADER)
    body = {
        "current_password": "not-it-at-all",  # allow-secret
        "new_password": "Another-pass-2026",  # allow-secret
    }
    codes = [
        client.put("/auth/me/password", headers=_h(person), json=body).status_code for _ in range(6)
    ]
    assert codes == [400] * 5 + [429]


def test_a_reset_password_has_a_maximum_length():
    r = client.post("/auth/reset-password", json={"token": "x", "new_password": "a" * 256})
    assert r.status_code == 422, r.text


# ── 12. Admin archiving ──────────────────────────────────────────────────────


def test_the_owner_is_told_once_when_an_admin_archives_their_listing():
    seller, admin = _login_new(UserRole.LAND_OWNER), _admin_session()
    listing = _listing(seller)
    for _ in range(2):
        r = client.patch(
            f"/api/admin/marketplace/listings/{listing['id']}/archive", headers=_h(admin)
        )
        assert r.status_code == 200, r.text
    assert _bells(seller) == [("listing_removed", "Listing Removed — Rice", None)]


# ── Feedback goes with the account; quantities read as people write them ─────


def test_deleting_an_account_deletes_the_feedback_it_sent():
    person, admin = _login_new(UserRole.TRADER), _admin_session()
    r = client.post(
        "/api/contact/submit-feedback",
        headers=_h(person),
        json={"subject": "Call me", "message": "0771234567"},
    )
    feedback_id = r.json()["id"]
    assert client.delete(f"/api/admin/users/{_uid(person)}", headers=_h(admin)).status_code == 204
    with TestingSessionLocal() as db:
        assert db.get(Feedback, feedback_id) is None


@pytest.mark.parametrize("asked, shown", [(10, "10"), (2.5, "2.5")])
def test_the_new_order_notice_drops_trailing_zeros(asked, shown):
    seller, _, _, _ = _trade(requested_quantity=asked)
    assert _bells(seller)[0][2].endswith(f"wants to buy {shown} kg.")
