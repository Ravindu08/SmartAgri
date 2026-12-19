"""
Audit phase 1 (2026-12-19): who can see a listing, how big a number may be, and
how often the costly endpoints may be called.
Run with: pytest backend/tests/test_abuse_and_bounds.py -v
"""

from uuid import UUID

import pytest
from fastapi.testclient import TestClient

import ml_service.app as ml
from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password
from app.main import app
from app.models.user import User, UserRole
from tests.auth_helpers import with_cookie
from tests.db import TestingSessionLocal

PASSWORD = "Password123!"  # allow-secret: throwaway test password


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _isolated_app():
    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _override_get_db
    limiter.enabled = False
    yield
    limiter.enabled = True
    limiter.reset()
    if previous is not None:
        app.dependency_overrides[get_db] = previous


@pytest.fixture
def limited():
    """Switch the rate limits on, with empty counters."""
    limiter.reset()
    limiter.enabled = True
    yield
    limiter.reset()
    limiter.enabled = False


client = TestClient(app, raise_server_exceptions=False)
ml_client = TestClient(ml.app, raise_server_exceptions=False)
_seq = 0


def _login_new(role: UserRole, **extra) -> dict:
    global _seq
    _seq += 1
    email = f"user-{_seq}@bounds-smartagri.com"
    db = TestingSessionLocal()
    db.add(
        User(
            full_name=f"User {_seq}",
            email=email,
            hashed_password=hash_password(PASSWORD),
            role=role,
            roles=[role.value],
            is_verified=True,
            **extra,
        )
    )
    db.commit()
    db.close()
    r = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    data = with_cookie(r)
    data["email"] = email
    return data


def _h(session) -> dict[str, str]:
    return {"Authorization": f"Bearer {session['access_token']}"}


def _post_listing(seller, **over):
    body = {"crop_name": "Rice", "quantity": 100, "unit": "kg", "price_per_unit": 100, **over}
    return client.post("/api/marketplace/listings", headers=_h(seller), json=body)


def _listing(seller, **over):
    r = _post_listing(seller, **over)
    assert r.status_code == 201, r.text
    return r.json()


def _get(listing, who=None):
    headers = _h(who) if who else {}
    return client.get(f"/api/marketplace/listings/{listing['id']}", headers=headers)


# ── H1: who may open a listing by its link ────────────────────────────────────


def _admin_session() -> dict:
    return _login_new(UserRole.ADMIN)


def test_an_active_listing_opens_for_anyone():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)
    assert _get(listing).status_code == 200
    assert _get(listing, buyer).status_code == 200


@pytest.mark.parametrize("hidden_status", ["Archived", "Sold"])
def test_an_archived_or_sold_listing_is_hidden_from_guests_and_others(hidden_status):
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    admin = _admin_session()
    listing = _listing(seller)
    r = client.put(
        f"/api/marketplace/listings/{listing['id']}",
        headers=_h(seller),
        json={"status": hidden_status},
    )
    assert r.status_code == 200, r.text
    assert _get(listing).status_code == 404
    assert _get(listing, buyer).status_code == 404
    assert _get(listing, seller).status_code == 200
    assert _get(listing, admin).status_code == 200


def test_a_listing_an_admin_took_down_is_hidden_from_guests():
    seller = _login_new(UserRole.LAND_OWNER)
    admin = _admin_session()
    listing = _listing(seller)
    r = client.patch(f"/api/admin/marketplace/listings/{listing['id']}/archive", headers=_h(admin))
    assert r.status_code == 200, r.text
    assert _get(listing).status_code == 404
    assert _get(listing, seller).status_code == 200


def test_a_suspended_sellers_listing_is_hidden_from_guests():
    seller = _login_new(UserRole.LAND_OWNER)
    listing = _listing(seller)
    db = TestingSessionLocal()
    db.query(User).filter(User.email == seller["email"]).update({"is_suspended": True})
    db.commit()
    db.close()
    assert _get(listing).status_code == 404


def test_a_bad_token_on_a_public_listing_is_treated_as_a_guest():
    seller = _login_new(UserRole.LAND_OWNER)
    listing = _listing(seller)
    r = client.get(
        f"/api/marketplace/listings/{listing['id']}", headers={"Authorization": "Bearer nonsense"}
    )
    assert r.status_code == 200


# ── H2: numbers have limits ───────────────────────────────────────────────────


@pytest.mark.parametrize(
    "field,value",
    [
        ("quantity", 1e308),
        ("quantity", 1_000_001),
        ("price_per_unit", 1e300),
        ("price_per_unit", 10_000_001),
        ("quantity", float("inf")),
    ],
)
def test_a_listing_with_an_absurd_number_is_refused(field, value):
    seller = _login_new(UserRole.LAND_OWNER)
    body = {"crop_name": "Rice", "quantity": 100, "unit": "kg", "price_per_unit": 100}
    body[field] = value
    # Starlette's JSON encoder refuses inf, so send the text JSON allows.
    import json

    r = client.post(
        "/api/marketplace/listings",
        headers={**_h(seller), "Content-Type": "application/json"},
        content=json.dumps(body),
    )
    assert r.status_code == 422, r.text


def test_the_largest_allowed_numbers_are_accepted():
    seller = _login_new(UserRole.LAND_OWNER)
    assert _post_listing(seller, quantity=1_000_000, price_per_unit=10_000_000).status_code == 201


@pytest.mark.parametrize("status", ["Sold", "Archived"])
def test_a_new_listing_starts_as_active(status):
    seller = _login_new(UserRole.LAND_OWNER)
    r = _post_listing(seller, status=status)
    assert r.status_code == 422, r.text


def test_an_update_with_an_absurd_number_is_refused():
    seller = _login_new(UserRole.LAND_OWNER)
    listing = _listing(seller)
    r = client.put(
        f"/api/marketplace/listings/{listing['id']}",
        headers=_h(seller),
        json={"price_per_unit": 1e300},
    )
    assert r.status_code == 422


def _order(buyer, listing, **over):
    body = {"listing_id": listing["id"], "requested_quantity": 1, **over}
    return client.post("/api/marketplace/orders", headers=_h(buyer), json=body)


def test_an_order_with_an_absurd_number_is_refused():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)
    assert _order(buyer, listing, proposed_price=1e300).status_code == 422
    assert _order(buyer, listing, requested_quantity=1e308).status_code == 422


def test_an_order_whose_total_cannot_be_stored_is_refused_before_it_is_made():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller, quantity=1_000_000, price_per_unit=10_000_000)
    r = _order(buyer, listing, requested_quantity=1_000_000)
    assert r.status_code == 400, r.text
    assert "too large" in r.json()["detail"]
    # Nothing was held back from the seller's stock.
    assert _get(listing, seller).json()["quantity"] == 1_000_000


def test_a_price_offer_that_makes_the_total_too_large_is_refused():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller, quantity=1_000_000, price_per_unit=1)
    order = _order(buyer, listing, requested_quantity=1_000_000).json()
    r = client.post(
        f"/api/marketplace/orders/{order['id']}/negotiation",
        headers=_h(seller),
        json={"message": "How about this", "proposed_price": 10_000_000},
    )
    assert r.status_code == 400, r.text


def test_paying_for_a_normal_order_still_works():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)
    order = _order(buyer, listing, requested_quantity=5, proposed_price=90).json()
    r = client.put(
        f"/api/marketplace/orders/{order['id']}/status",
        headers=_h(seller),
        json={"status": "Confirmed"},
    )
    assert r.status_code == 200, r.text
    r = client.post(f"/api/marketplace/orders/{order['id']}/payment/simulate", headers=_h(buyer))
    assert r.status_code == 200, r.text
    assert r.json()["amount"] == 450


def test_the_payment_step_refuses_a_total_that_cannot_be_stored():
    """Even if a huge total got into the table some other way, paying is a 400, not a 500."""
    from app.models.marketplace import MarketplaceOrder
    from app.services.payment_service import simulate_payment

    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)
    order_id = _order(buyer, listing, requested_quantity=5, proposed_price=90).json()["id"]
    client.put(
        f"/api/marketplace/orders/{order_id}/status",
        headers=_h(seller),
        json={"status": "Confirmed"},
    )
    db = TestingSessionLocal()
    order = db.get(MarketplaceOrder, UUID(order_id))
    # Each is allowed alone; together they do not fit the payment column.
    order.agreed_price, order.requested_quantity = 10_000_000, 999_999
    db.commit()
    with pytest.raises(ValueError, match="too large"):
        simulate_payment(db, order)
    db.close()
    r = client.post(f"/api/marketplace/orders/{order_id}/payment/simulate", headers=_h(buyer))
    assert r.status_code == 400, r.text


# ── H3: rate limits ───────────────────────────────────────────────────────────


def _statuses(call, times):
    return [call().status_code for _ in range(times)]


def test_creating_listings_is_limited_per_user(limited):
    seller, other = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.LAND_OWNER)
    codes = _statuses(lambda: _post_listing(seller), 22)
    assert codes[:20] == [201] * 20
    assert codes[20:] == [429, 429]
    # Another user from the same address is not locked out by the first.
    assert _post_listing(other).status_code == 201


def test_placing_orders_is_limited_per_user(limited):
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller, quantity=1000)
    codes = _statuses(lambda: _order(buyer, listing), 32)
    assert codes[:30] == [201] * 30
    assert codes[30:] == [429, 429]


def test_negotiation_messages_are_limited_per_user(limited):
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    listing = _listing(seller)
    order = _order(buyer, listing).json()

    def note():
        return client.post(
            f"/api/marketplace/orders/{order['id']}/negotiation",
            headers=_h(buyer),
            json={"message": "hello"},
        )

    codes = _statuses(note, 62)
    assert codes[:60] == [200] * 60
    assert codes[60:] == [429, 429]


def test_ratings_and_payments_and_feedback_are_limited(limited):
    buyer = _login_new(UserRole.TRADER)
    # An unknown order is a 404; it still counts against the limit.
    fake = "00000000-0000-0000-0000-000000000000"
    rate = _statuses(
        lambda: client.post(f"/api/ratings/orders/{fake}", headers=_h(buyer), json={"score": 5}), 22
    )
    assert rate[:20] == [404] * 20 and rate[20:] == [429, 429]
    pay = _statuses(
        lambda: client.post(f"/api/marketplace/orders/{fake}/payment/simulate", headers=_h(buyer)),
        22,
    )
    assert pay[:20] == [404] * 20 and pay[20:] == [429, 429]
    body = {"type": "bug", "subject": "Hello", "message": "A message long enough to pass"}
    fb = _statuses(
        lambda: client.post("/api/contact/submit-feedback", headers=_h(buyer), json=body), 12
    )
    assert fb[:10] == [201] * 10 and fb[10:] == [429, 429]


def test_the_guest_weather_tool_is_limited_per_address(limited):
    codes = _statuses(lambda: ml_client.get("/weather", params={"district": "Nowhere"}), 32)
    assert codes[:30] == [400] * 30
    assert codes[30:] == [429, 429]


def test_the_guest_prediction_tool_is_limited_per_address(limited):
    from tests.test_api import VALID_FULL

    codes = _statuses(lambda: ml_client.post("/predict/full", json=VALID_FULL), 22)
    assert 429 in codes[20:] and 429 not in codes[:20]


# ── M7: paging and search ─────────────────────────────────────────────────────


def test_listings_come_in_pages():
    seller = _login_new(UserRole.LAND_OWNER)
    for i in range(5):
        _listing(seller, crop_name=f"Paged {i}")
    first = client.get("/api/marketplace/listings", params={"search": "Paged", "limit": 2})
    assert first.status_code == 200
    assert len(first.json()) == 2
    second = client.get(
        "/api/marketplace/listings", params={"search": "Paged", "limit": 2, "offset": 2}
    )
    ids = {x["id"] for x in first.json()} | {x["id"] for x in second.json()}
    assert len(second.json()) == 2 and len(ids) == 4
    last = client.get(
        "/api/marketplace/listings", params={"search": "Paged", "limit": 2, "offset": 4}
    )
    assert len(last.json()) == 1


def test_the_default_page_is_24_and_the_most_is_100():
    seller = _login_new(UserRole.LAND_OWNER)
    for i in range(26):
        _listing(seller, crop_name=f"Many {i}")
    assert len(client.get("/api/marketplace/listings", params={"search": "Many"}).json()) == 24
    assert client.get("/api/marketplace/listings", params={"limit": 101}).status_code == 422
    assert client.get("/api/marketplace/listings", params={"limit": 0}).status_code == 422
    assert client.get("/api/marketplace/listings", params={"offset": -1}).status_code == 422


def test_a_page_can_be_one_kind_of_listing_in_price_order():
    owner = _login_new(UserRole.LAND_OWNER)
    trader = _login_new(UserRole.TRADER)
    for price in (30, 10, 20):
        _listing(owner, crop_name="Sorted crop", price_per_unit=price)
    _listing(trader, crop_name="Sorted tool", listing_type="product", price_per_unit=5)
    base = {"search": "Sorted", "listing_type": "crop"}
    up = client.get("/api/marketplace/listings", params={**base, "sort": "price_asc"}).json()
    assert [x["price_per_unit"] for x in up] == [10, 20, 30]
    down = client.get("/api/marketplace/listings", params={**base, "sort": "price_desc"}).json()
    assert [x["price_per_unit"] for x in down] == [30, 20, 10]
    assert client.get("/api/marketplace/listings", params={"sort": "nonsense"}).status_code == 422


def test_percent_and_underscore_in_a_search_are_plain_characters():
    seller = _login_new(UserRole.LAND_OWNER)
    _listing(seller, crop_name="Plain Beans")
    _listing(seller, crop_name="100% Organic Beans")
    _listing(seller, crop_name="Snake_case Beans")
    found = client.get("/api/marketplace/listings", params={"search": "%"}).json()
    assert [x["crop_name"] for x in found] == ["100% Organic Beans"]
    found = client.get("/api/marketplace/listings", params={"search": "e_c"}).json()
    assert [x["crop_name"] for x in found] == ["Snake_case Beans"]


# ── L7 and reviews ────────────────────────────────────────────────────────────


def test_only_the_two_parties_can_read_an_orders_rating():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    stranger = _login_new(UserRole.TRADER)
    listing = _listing(seller)
    order = _order(buyer, listing).json()
    path = f"/api/ratings/orders/{order['id']}"
    assert client.get(path, headers=_h(buyer)).status_code == 200
    assert client.get(path, headers=_h(seller)).status_code == 200
    assert client.get(path, headers=_h(stranger)).status_code == 403
    assert (
        client.get(
            "/api/ratings/orders/00000000-0000-0000-0000-000000000000", headers=_h(buyer)
        ).status_code
        == 404
    )
