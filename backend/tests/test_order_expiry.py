"""
Week-old Pending orders are cancelled once, with their stock given back, whether
the hourly job or a user's order list finds them first.
"""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.db.database import docker_address
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceListingStatus,
    MarketplaceOrder,
    MarketplaceOrderStatus,
)
from app.models.user import User, UserRole
from app.services.marketplace_service import expire_stale_pending_orders, restore_order_stock
from tests.db import TestingSessionLocal, engine

needs_row_locks = pytest.mark.skipif(
    engine.dialect.name != "postgresql", reason="SQLite has no row locks"
)


def _listing_with_orders(*ages_in_days: int) -> tuple:
    """A sold-out listing with one 10 kg Pending order of each age."""
    with TestingSessionLocal() as db:
        users = [
            User(
                full_name=n,
                email=f"{n}-{uuid4().hex}@x.test",
                hashed_password="x",  # allow-secret
                role=UserRole.TRADER,
            )
            for n in ("seller", "buyer")
        ]
        db.add_all(users)
        db.flush()
        listing = MarketplaceListing(
            owner_id=users[0].id,
            crop_name="Chilli",
            crop_type="vegetable",
            quantity=0,
            price_per_unit=100,
            status=MarketplaceListingStatus.SOLD,
        )
        db.add(listing)
        db.flush()
        orders = [
            MarketplaceOrder(
                listing_id=listing.id,
                seller_id=users[0].id,
                buyer_id=users[1].id,
                requested_quantity=10,
                created_at=datetime.now(timezone.utc) - timedelta(days=age),
            )
            for age in ages_in_days
        ]
        db.add_all(orders)
        db.commit()
        return listing.id, [o.id for o in orders]


def _state(listing_id, order_ids) -> tuple:
    with TestingSessionLocal() as db:
        listing = db.get(MarketplaceListing, listing_id)
        statuses = [db.get(MarketplaceOrder, i).status for i in order_ids]
        return listing.quantity, listing.status, statuses


def test_only_week_old_orders_expire_and_stock_returns_once():
    listing_id, order_ids = _listing_with_orders(8, 9, 1)
    with TestingSessionLocal() as db:
        assert expire_stale_pending_orders(db) == 2
        assert expire_stale_pending_orders(db) == 0
    quantity, status, statuses = _state(listing_id, order_ids)
    assert (quantity, status) == (20, MarketplaceListingStatus.ACTIVE)
    assert statuses == [
        MarketplaceOrderStatus.CANCELLED,
        MarketplaceOrderStatus.CANCELLED,
        MarketplaceOrderStatus.PENDING,
    ]


@needs_row_locks
def test_an_order_being_changed_is_left_alone():
    listing_id, order_ids = _listing_with_orders(8)
    with TestingSessionLocal() as seller, TestingSessionLocal() as job:
        seller.execute(
            select(MarketplaceOrder.id).where(MarketplaceOrder.id == order_ids[0]).with_for_update()
        )
        # Without skip_locked this would wait for the seller; fail instead of hanging.
        job.connection().exec_driver_sql("SET lock_timeout = '3s'")
        assert expire_stale_pending_orders(job) == 0
        seller.rollback()
    assert _state(listing_id, order_ids)[2] == [MarketplaceOrderStatus.PENDING]


@needs_row_locks
def test_stock_taken_meanwhile_is_not_overwritten():
    """Reject, cancel, expiry and account deletion all give stock back this way."""
    listing_id, order_ids = _listing_with_orders(1)
    with TestingSessionLocal() as db:
        order = db.get(MarketplaceOrder, order_ids[0])
        assert order.listing.quantity == 0  # loaded before the change below
        with TestingSessionLocal() as other:
            other.get(MarketplaceListing, listing_id).quantity = 5
            other.commit()
        restore_order_stock(db, order)
        db.commit()
    assert _state(listing_id, order_ids)[0] == 15


def test_the_worker_swaps_only_the_docker_database_address():
    swapped = docker_address("postgresql+psycopg2://u:pw@127.0.0.1:5434/smartagri_audit", "db:5432")
    assert swapped == "postgresql+psycopg2://u:pw@db:5432/smartagri_audit"
    for other in ("postgresql://u:pw@127.0.0.1:5432/smartagri", "postgresql://u:pw@db:5434/x"):
        assert docker_address(other, "db:5432") == other
