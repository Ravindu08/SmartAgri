"""Download my data: it holds the user's own records and nothing private about anyone else."""

import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.limiter import limiter
from app.core.security import hash_password
from app.main import app
from app.models.activity import Feedback
from app.models.crop import Crop
from app.models.farm import Farm
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceNegotiationMessage,
    MarketplaceOrder,
)
from app.models.notification import Notification
from app.models.payment import Payment
from app.models.rating import Rating
from app.models.user import User, UserRole
from tests.db import TestingSessionLocal

PASSWORD = "Password123!"  # allow-secret
OTHER_EMAIL = "export-trader@export-smartagri.com"
OTHER_PHONE = "0779990001"
OTHER_NAME = "Export Trader"
GATEWAY_PAYLOAD = "merchant-secret-payload-xyz"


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
    if previous is not None:
        app.dependency_overrides[get_db] = previous


client = TestClient(app)


def _user(db, email, name, role, phone=None) -> User:
    user = User(
        full_name=name,
        email=email,
        hashed_password=hash_password(PASSWORD),
        role=role,
        roles=[role.value],
        is_verified=True,
        phone_number=phone,
    )
    db.add(user)
    db.flush()
    return user


@pytest.fixture(scope="module")
def world():
    """A land owner and a trader who did one order together, plus a bystander's farm."""
    with TestingSessionLocal() as db:
        owner = _user(db, "export-owner@export-smartagri.com", "Export Owner", UserRole.LAND_OWNER)
        trader = _user(db, OTHER_EMAIL, OTHER_NAME, UserRole.TRADER, OTHER_PHONE)
        bystander = _user(db, "export-by@export-smartagri.com", "By Stander", UserRole.LAND_OWNER)
        farm = Farm(
            farm_name="Owner Farm", location="Kandy", farm_size=2, soil_type="Loam",
            season="Maha", owner_id=owner.id, image_data="data:image/png;base64,AAAA",
        )  # fmt: skip
        db.add_all(
            [
                farm,
                Farm(
                    farm_name="Bystander Farm", location="Galle", farm_size=1, soil_type="Clay",
                    season="Yala", owner_id=bystander.id,
                ),
            ]
        )  # fmt: skip
        db.flush()
        db.add(
            Crop(
                farm_id=farm.id, owner_id=owner.id, crop_name="Rice", crop_type="Cereal",
                category="Grain", growth_stage="seedling", planting_date=date(2026, 1, 1),
                expected_harvest_date=date(2026, 5, 1), status="active",
            )
        )  # fmt: skip
        listing = MarketplaceListing(
            owner_id=owner.id, crop_name="Rice", crop_type="Cereal", quantity=100,
            price_per_unit=120,
        )  # fmt: skip
        db.add(listing)
        db.flush()
        order = MarketplaceOrder(
            listing_id=listing.id, buyer_id=trader.id, seller_id=owner.id, requested_quantity=10,
            buyer_note="please pack in sacks",
        )  # fmt: skip
        db.add(order)
        db.flush()
        db.add_all(
            [
                MarketplaceNegotiationMessage(
                    order_id=order.id, sender_id=trader.id, message="Can you do 110?"
                ),
                Payment(order_id=order.id, amount=1200, raw_notify_payload=GATEWAY_PAYLOAD),
                Rating(order_id=order.id, rater_id=trader.id, ratee_id=owner.id, score=5,
                       comment="Great"),
                Notification(user_id=owner.id, type="order", title="New order"),
                Feedback(user_id=owner.id, subject="Hello", message="A question"),
            ]
        )  # fmt: skip
        db.commit()
        return {"owner": owner.email, "bystander": bystander.email}


def _export(email: str):
    login = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return client.get("/auth/me/export", headers={"Authorization": f"Bearer {token}"})


def test_needs_sign_in(world):
    assert client.get("/auth/me/export").status_code == 401


def test_download_is_a_json_attachment(world):
    r = _export(world["owner"])
    assert r.status_code == 200
    assert "attachment" in r.headers["content-disposition"]
    assert r.headers["cache-control"] == "no-store"
    assert r.json()["profile"]["email"] == world["owner"]


def test_holds_the_users_own_records(world):
    data = _export(world["owner"]).json()
    assert [f["farm_name"] for f in data["farms"]] == ["Owner Farm"]
    assert [c["crop_name"] for c in data["crops"]] == ["Rice"]
    assert len(data["listings"]) == 1
    (order,) = data["orders"]
    assert order["your_role"] == "seller"
    assert order["buyer_note"] == "please pack in sacks"
    assert order["messages"] == [
        {"message": "Can you do 110?", "proposed_price": None,
         "created_at": order["messages"][0]["created_at"], "from": "other party"}
    ]  # fmt: skip
    assert order["payments"][0]["amount"] == 1200
    assert data["ratings"][0]["direction"] == "received"
    assert data["notifications"][0]["title"] == "New order"
    assert data["feedback"][0]["subject"] == "Hello"


def test_other_people_appear_by_name_only(world):
    text = _export(world["owner"]).text
    data = json.loads(text)
    assert data["orders"][0]["other_party"] == OTHER_NAME
    assert data["ratings"][0]["other_party"] == OTHER_NAME
    assert OTHER_EMAIL not in text
    assert OTHER_PHONE not in text


def test_never_holds_secrets_or_other_accounts_data(world):
    text = _export(world["owner"]).text
    assert "hashed_password" not in text
    assert hash_password("x")[:7] not in text  # the hash prefix, e.g. $argon2
    assert GATEWAY_PAYLOAD not in text
    assert "Bystander Farm" not in text
    assert "base64" not in text  # an inline photo is left out, only stored paths are listed


def test_a_user_only_gets_their_own_file(world):
    data = _export(world["bystander"]).json()
    assert [f["farm_name"] for f in data["farms"]] == ["Bystander Farm"]
    assert data["orders"] == [] and data["listings"] == []
