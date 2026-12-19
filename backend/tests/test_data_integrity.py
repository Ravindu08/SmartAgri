"""
Audit phase 3 (2026-12-19): the shape of the stored data (M5 + bug 7), the Visitor
role (M4), and what an admin may and may not do (M8).
Run with: pytest backend/tests/test_data_integrity.py -v  (also on PostgreSQL)
"""

from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import UUID

import pytest
from sqlalchemy import Date, Numeric, select
from sqlalchemy.exc import IntegrityError

import ml_service.app as ml
from app.models.cultivation import CultivationSession, CultivationTask
from app.models.farm import Farm
from app.models.marketplace import MarketplaceListing, MarketplaceOrder
from app.models.rating import Rating
from app.models.user import User, UserRole
from app.services import account_deletion
from tests.db import TestingSessionLocal
from tests.test_account_deletion import _complete_order, uploads  # noqa: F401
from tests.test_security_fixes import (  # noqa: F401 — _isolated_app is a fixture
    _h,
    _isolated_app,
    _listing,
    _login_new,
    _order,
    _set_status,
    client,
)

ROOT = Path(__file__).resolve().parents[2]


def _column(model, name):
    return model.__table__.c[name]


def _post(seller, **over):
    body = {"crop_name": "Rice", "quantity": 5, "unit": "kg", "price_per_unit": 5, **over}
    return client.post("/api/marketplace/listings", headers=_h(seller), json=body)


def _listing_row(listing_id):
    with TestingSessionLocal() as db:
        row = db.get(MarketplaceListing, UUID(listing_id))
        return row.quantity, row.status.value


# ── M5: money and quantities are exact numbers ────────────────────────────────


def test_stock_and_money_columns_are_exact_numbers():
    for model, name, scale in (
        (MarketplaceListing, "quantity", 3),
        (MarketplaceListing, "price_per_unit", 2),
        (MarketplaceOrder, "requested_quantity", 3),
        (MarketplaceOrder, "proposed_price", 2),
        (MarketplaceOrder, "agreed_price", 2),
        (MarketplaceOrder, "counter_offer_price", 2),
        (Farm, "farm_size", 3),
    ):
        col_type = _column(model, name).type
        assert isinstance(col_type, Numeric), f"{model.__name__}.{name} is {col_type!r}"
        assert col_type.scale == scale, f"{model.__name__}.{name} scale {col_type.scale}"


def test_the_api_still_sends_plain_numbers():
    seller = _login_new(UserRole.LAND_OWNER)
    made = _post(seller, quantity=2.5, price_per_unit=99.9).json()
    assert (made["quantity"], made["price_per_unit"]) == (2.5, 99.9)
    assert isinstance(made["quantity"], float) and isinstance(made["price_per_unit"], float)


def test_bug7_stock_that_adds_up_exactly_is_marked_sold():
    """1 - 0.7 - 0.3 is 5.5e-17 in floating point, so the listing stayed on sale at no stock."""
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    made = _listing(seller, quantity=1, price=100)
    _order(buyer, made, quantity=0.7, proposed_price=100)
    _order(buyer, made, quantity=0.3, proposed_price=100)
    quantity, status = _listing_row(made["id"])
    assert quantity == 0, quantity
    assert status == "Sold"


def test_bug7_a_cancelled_order_gives_back_exactly_what_it_took():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    made = _listing(seller, quantity=0.3, price=100)
    order = _order(buyer, made, quantity=0.1, proposed_price=100)
    assert _set_status(buyer, order, "Cancelled").status_code == 200
    quantity, _ = _listing_row(made["id"])
    assert quantity == Decimal("0.3"), quantity


def test_extra_decimals_are_rounded_and_a_value_that_rounds_to_nothing_is_refused():
    seller = _login_new(UserRole.LAND_OWNER)
    made = _post(seller, quantity=1.23456, price_per_unit=10.456).json()
    assert (made["quantity"], made["price_per_unit"]) == (1.235, 10.46)
    for body in ({"quantity": 0.0001}, {"price_per_unit": 0.001}):
        r = _post(seller, **body)
        assert r.status_code == 422, (body, r.text)


def test_the_database_refuses_nonsense_rows():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    made = _listing(seller)
    order = _order(buyer, made)
    sid, bid = seller["user"]["id"], buyer["user"]["id"]
    bad_rows = {
        "negative stock": lambda: MarketplaceListing(
            owner_id=sid, crop_name="x", crop_type="x", unit="kg", quantity=-1, price_per_unit=1
        ),
        "free listing": lambda: MarketplaceListing(
            owner_id=sid, crop_name="x", crop_type="x", unit="kg", quantity=1, price_per_unit=0
        ),
        "empty order": lambda: MarketplaceOrder(
            listing_id=UUID(made["id"]), buyer_id=bid, seller_id=sid, requested_quantity=0
        ),
        "rating of 6": lambda: Rating(
            order_id=UUID(order["id"]), rater_id=bid, ratee_id=sid, score=6
        ),
        "rating of 0": lambda: Rating(
            order_id=UUID(order["id"]), rater_id=bid, ratee_id=sid, score=0
        ),
        "empty farm": lambda: Farm(
            farm_name="F", location="L", farm_size=0, soil_type="s", season="Yala", owner_id=sid
        ),
    }
    for name, build in bad_rows.items():
        with TestingSessionLocal() as db:
            db.add(build())
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()
        assert name  # which row failed shows in the traceback above


def test_cultivation_sessions_belong_to_a_real_user_and_use_real_dates():
    user_fk = _column(CultivationSession, "user_id").foreign_keys
    assert {fk.target_fullname for fk in user_fk} == {"users.id"}
    assert isinstance(_column(CultivationSession, "planting_date").type, Date)
    assert isinstance(_column(CultivationTask, "scheduled_date").type, Date)


def test_the_cultivation_api_keeps_sending_iso_dates(monkeypatch):
    import ml_service.cultivation.routes as cultivation_routes

    monkeypatch.setattr(cultivation_routes, "_SessionLocal", TestingSessionLocal)
    user = _login_new(UserRole.LAND_OWNER)
    uid = str(user["user"]["id"])
    ml.app.dependency_overrides[ml.current_user_id] = lambda: uid
    try:
        from fastapi.testclient import TestClient

        ml_client = TestClient(ml.app, raise_server_exceptions=False)
        planting = date.today().isoformat()
        started = ml_client.post(
            "/cultivation",
            json={"user_id": uid, "crop": "Tomato", "planting_date": planting},
        )
        assert started.status_code in (200, 201), started.text
        body = started.json()
        assert body["user_id"] == uid and body["planting_date"] == planting
        assert all(len(t["scheduled_date"]) == 10 for t in body["tasks"].values())
        listed = ml_client.get(f"/cultivation/{uid}").json()["sessions"]
        assert listed and listed[0]["planting_date"] == planting
    finally:
        ml.app.dependency_overrides[ml.current_user_id] = lambda: "900001"


# ── M4: no Visitor role ───────────────────────────────────────────────────────


def test_there_is_no_visitor_role():
    assert "Visitor" not in {role.value for role in UserRole}
    assert {role.value for role in UserRole} == {"Admin", "Land Owner", "Trader"}


def test_a_deleted_account_with_finished_orders_is_a_closed_shell(uploads):  # noqa: F811
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    sid = seller["user"]["id"]
    _complete_order(seller, buyer, _listing(seller))
    with TestingSessionLocal() as db:
        account_deletion.delete_account_now(db, sid)
        db.commit()
    with TestingSessionLocal() as db:
        shell = db.get(User, sid)
        assert shell.deleted_at is not None and shell.is_suspended
        assert shell.roles == []
        assert shell.hashed_password == "!deleted"  # allow-secret
    assert client.get("/auth/me", headers=_h(seller)).status_code == 401
    # The other side still sees the name of a deleted user on the order.
    orders = client.get("/api/marketplace/orders", headers=_h(buyer)).json()
    assert orders and orders[0]["seller_name"] == "Deleted user"


def test_registering_as_visitor_is_refused():
    r = client.post(
        "/auth/register",
        json={
            "full_name": "Vi Sitor",
            "email": "vi.sitor@data-smartagri.com",
            "password": "Password123!",  # allow-secret: throwaway test password
            "roles": ["Visitor"],
        },
    )
    assert r.status_code == 422, r.text


def test_an_account_with_an_open_order_still_cannot_be_deleted():
    seller, buyer = _login_new(UserRole.LAND_OWNER), _login_new(UserRole.TRADER)
    _order(buyer, _listing(seller))
    assert client.delete("/auth/me", headers=_h(buyer)).status_code == 409


# ── M8: what an admin may do ──────────────────────────────────────────────────


@pytest.mark.parametrize(
    "change",
    [
        {"roles": ["Land Owner"]},
        {"full_name": "Renamed By Admin"},
        {"email": "renamed@data-smartagri.com"},
    ],
)
def test_an_admin_can_only_suspend_never_edit_an_account(change):
    admin, user = _login_new(UserRole.ADMIN), _login_new(UserRole.TRADER)
    uid = user["user"]["id"]
    r = client.patch(f"/api/admin/users/{uid}", headers=_h(admin), json=change)
    assert r.status_code == 422, r.text
    with TestingSessionLocal() as db:
        kept = db.get(User, uid)
        assert (kept.roles, kept.email, kept.full_name) == (
            ["Trader"],
            user["user"]["email"],
            user["user"]["full_name"],
        )


def test_an_admin_can_suspend_and_unsuspend():
    admin, user = _login_new(UserRole.ADMIN), _login_new(UserRole.TRADER)
    uid = user["user"]["id"]
    ok = client.patch(f"/api/admin/users/{uid}", headers=_h(admin), json={"is_suspended": True})
    assert ok.status_code == 200 and ok.json()["is_suspended"] is True
    back = client.patch(f"/api/admin/users/{uid}", headers=_h(admin), json={"is_suspended": False})
    assert back.status_code == 200 and back.json()["is_suspended"] is False


def test_an_admin_cannot_create_accounts():
    admin = _login_new(UserRole.ADMIN)
    body = {
        "full_name": "New Person",
        "email": "new@data-smartagri.com",
        "password": "Password123!",  # allow-secret: throwaway test password
    }
    assert client.post("/api/admin/users", headers=_h(admin), json=body).status_code == 405
    with TestingSessionLocal() as db:
        assert db.execute(select(User).where(User.email == body["email"])).first() is None


def test_feedback_is_sent_to_the_contact_router_not_the_admin_one():
    user = _login_new(UserRole.TRADER)
    body = {"type": "feedback", "subject": "Hello", "message": "A short note"}
    assert client.post("/api/admin/submit-feedback", headers=_h(user), json=body).status_code == 404
    r = client.post("/api/contact/submit-feedback", headers=_h(user), json=body)
    assert r.status_code == 201, r.text
    assert client.post("/api/contact/submit-feedback", json=body).status_code == 401


def test_the_readme_does_not_promise_admin_role_editing():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert "Admin grants" not in readme
    assert "role assignment" not in readme
