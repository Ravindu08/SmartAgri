"""
Live updates: who is told what, only after a save, and who may listen.
The one Redis test needs TEST_REDIS_URL (CI sets it).
"""

import asyncio
import os
import time
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from starlette.websockets import WebSocketDisconnect

from app.core import live
from app.core.deps import get_db
from app.core.security import create_access_token, token_claims
from app.main import app
from app.models.job_run import JobRun
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceNegotiationMessage,
    MarketplaceOrder,
    MarketplaceOrderStatus,
)
from app.models.user import User, UserRole
from app.routers import live as live_router
from app.services import live_events
from app.services.notification_service import create_notification
from tests.db import TestingSessionLocal

client = TestClient(app)


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _isolated(monkeypatch):
    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _override_get_db
    monkeypatch.delenv("REDIS_URL", raising=False)
    monkeypatch.setattr(live, "_client", None)
    # So that a test that should fail does so in seconds instead of hanging.
    monkeypatch.setattr(live_router, "HEARTBEAT_SECONDS", 0.05)
    yield
    live._subscribers.clear()
    if previous is not None:
        app.dependency_overrides[get_db] = previous
    else:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def sent(monkeypatch):
    """Every signal the hooks publish, instead of delivering it."""
    seen: list[tuple[str, str]] = []
    monkeypatch.setattr(live_events, "publish", lambda target, kind: seen.append((target, kind)))
    return seen


def _user(role: UserRole = UserRole.TRADER) -> int:
    with TestingSessionLocal() as db:
        user = User(
            full_name="Live Tester",
            email=f"live-{uuid4().hex}@example.com",
            hashed_password="x",  # allow-secret
            role=role,
            is_verified=True,
        )
        db.add(user)
        db.commit()
        return user.id


def _headers(user_id: int) -> dict:
    with TestingSessionLocal() as db:
        token = create_access_token(token_claims(db.get(User, user_id)))
    return {"Authorization": f"Bearer {token}"}


def _change(user_id: int, **values) -> None:
    with TestingSessionLocal() as db:
        user = db.get(User, user_id)
        for name, value in values.items():
            setattr(user, name, value)
        db.commit()


def _ticket(user_id: int) -> str:
    response = client.post("/api/ws-ticket", headers=_headers(user_id))
    assert response.status_code == 200, response.text
    return response.json()["ticket"]


def _next(socket) -> dict:
    """The next message that is not a heartbeat."""
    for _ in range(20):
        message = socket.receive_json()
        if message["type"] != "ping":
            return message
    raise AssertionError("only heartbeats arrived")


def _close_code(socket) -> int:
    with pytest.raises(WebSocketDisconnect) as closed:
        for _ in range(20):
            socket.receive_json()
    return closed.value.code


# ── Who may listen ───────────────────────────────────────────────────────────


def test_a_ticket_needs_a_signed_in_user_with_their_own_password():
    assert client.post("/api/ws-ticket").status_code == 401
    imported = _user()
    _change(imported, must_change_password=True)
    assert client.post("/api/ws-ticket", headers=_headers(imported)).status_code == 403


def test_a_ticket_opens_one_socket_once():
    ticket = _ticket(_user())
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"ticket": ticket})
        assert socket.receive_json() == {"type": "ready"}
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"ticket": ticket})
        assert _close_code(socket) == 4401


@pytest.mark.parametrize("first", ["not json", "{}", '{"ticket": 5}', '{"ticket": "made-up"}'])
def test_anything_but_a_real_ticket_is_refused(first):
    with client.websocket_connect("/ws") as socket:
        socket.send_text(first)
        assert _close_code(socket) == 4401


def test_an_expired_ticket_is_refused(monkeypatch):
    monkeypatch.setattr(live, "TICKET_SECONDS", -1)
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"ticket": _ticket(_user())})
        assert _close_code(socket) == 4401


def test_another_sites_page_cannot_open_the_socket():
    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect("/ws", headers={"origin": "https://evil.example"}):
            pass
    assert closed.value.code == 4403
    for origin in ("http://localhost:5173", "http://testserver"):
        with client.websocket_connect("/ws", headers={"origin": origin}) as socket:
            socket.send_json({"ticket": _ticket(_user())})
            assert socket.receive_json() == {"type": "ready"}


@pytest.mark.parametrize(
    "change", [{"is_suspended": True}, {"token_version": 7}, {"deleted_at": datetime.now()}]
)
def test_the_socket_closes_as_soon_as_access_ends(change, monkeypatch):
    # A slow heartbeat, so only the signal can close it this quickly.
    monkeypatch.setattr(live_router, "HEARTBEAT_SECONDS", 3)
    user = _user()
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"ticket": _ticket(user)})
        assert socket.receive_json() == {"type": "ready"}
        started = time.monotonic()
        _change(user, **change)
        assert _close_code(socket) == 4401
        assert time.monotonic() - started < 2


def test_the_heartbeat_check_catches_a_change_that_sent_no_signal(monkeypatch):
    user = _user()
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"ticket": _ticket(user)})
        assert socket.receive_json() == {"type": "ready"}
        assert socket.receive_json() == {"type": "ping"}
        with TestingSessionLocal() as db:  # a Core update: the hooks never see it
            db.execute(update(User).where(User.id == user).values(is_suspended=True))
            db.commit()
        assert _close_code(socket) == 4401


def test_a_signal_reaches_its_owner_and_nobody_else(monkeypatch):
    mine, other = _user(), _user()
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"ticket": _ticket(mine)})
        assert socket.receive_json() == {"type": "ready"}
        live.publish(live.user_target(other), "order.created")
        live.publish(live.ADMINS, "job.finished")
        live.publish(live.user_target(mine), "notification.created")
        assert _next(socket) == {"type": "notification.created"}


# ── Who is told what ─────────────────────────────────────────────────────────


def _listing(owner: int) -> object:
    with TestingSessionLocal() as db:
        listing = MarketplaceListing(
            owner_id=owner, crop_name="Okra", crop_type="vegetable", quantity=50, price_per_unit=90
        )
        db.add(listing)
        db.commit()
        return listing.id


def _order(listing, seller: int, buyer: int, status=MarketplaceOrderStatus.PENDING) -> object:
    with TestingSessionLocal() as db:
        order = MarketplaceOrder(
            listing_id=listing,
            seller_id=seller,
            buyer_id=buyer,
            requested_quantity=5,
            status=status,
        )
        db.add(order)
        db.commit()
        return order.id


def _targets(sent: list, kind: str) -> set:
    return {target for target, message_type in sent if message_type == kind}


def _both(a: int, b: int) -> set:
    return {live.user_target(a), live.user_target(b)}


def test_orders_and_notes_signal_both_sides(sent):
    seller, buyer = _user(), _user()
    order = _order(_listing(seller), seller, buyer)
    assert _targets(sent, "order.created") == _both(seller, buyer)

    sent.clear()
    with TestingSessionLocal() as db:
        db.get(MarketplaceOrder, order).status = MarketplaceOrderStatus.CONFIRMED
        db.commit()
    assert _targets(sent, "order.status_changed") == _both(seller, buyer)

    sent.clear()
    with TestingSessionLocal() as db:
        db.add(MarketplaceNegotiationMessage(order_id=order, sender_id=buyer, message="Tomorrow?"))
        db.commit()
    assert _targets(sent, "negotiation.message") == _both(seller, buyer)


def test_a_listing_change_reaches_the_owner_and_open_orders_only(sent):
    owner, waiting, finished = _user(), _user(), _user()
    listing = _listing(owner)
    _order(listing, owner, waiting)
    _order(listing, owner, finished, MarketplaceOrderStatus.COMPLETED)
    sent.clear()
    with TestingSessionLocal() as db:
        db.get(MarketplaceListing, listing).price_per_unit = 95
        db.commit()
    assert sent and _targets(sent, "listing.updated") == _both(owner, waiting)


def test_nothing_is_said_until_the_save_succeeds(sent):
    user = _user()
    with TestingSessionLocal() as db:
        create_notification(db, user_id=user, type="x", title="Held back")
        assert sent == []
        db.rollback()
        db.commit()
        assert sent == []
        create_notification(db, user_id=user, type="x", title="Saved")
        db.commit()
    assert sent == [(live.user_target(user), "notification.created")]


def test_only_a_finished_job_tells_the_admins(sent):
    with TestingSessionLocal() as db:
        run = JobRun(job=f"test.{uuid4().hex}", started_at=datetime.now(timezone.utc))
        db.add(run)
        db.commit()
        assert sent == []
        run.finished_at = datetime.now(timezone.utc)
        db.commit()
    assert sent == [(live.ADMINS, "job.finished")]


@pytest.mark.skipif(not os.getenv("TEST_REDIS_URL"), reason="set TEST_REDIS_URL")
def test_signals_and_tickets_go_through_redis(monkeypatch):
    monkeypatch.setenv("REDIS_URL", os.environ["TEST_REDIS_URL"])
    ticket = live.issue_ticket(12, 3)
    assert live._tickets.get(ticket) is None
    assert live.redeem_ticket(ticket) == (12, 3)
    assert live.redeem_ticket(ticket) is None

    async def one_signal() -> dict:
        listener = asyncio.create_task(live.listen())
        queue = live.subscribe(live.user_target(12))
        try:
            for _ in range(50):  # the subscription takes a moment to start
                live.publish(live.user_target(12), "order.created")
                try:
                    return await asyncio.wait_for(queue.get(), 0.1)
                except TimeoutError:
                    continue
            raise AssertionError("nothing came back through Redis")
        finally:
            listener.cancel()
            live.unsubscribe(queue)

    assert asyncio.run(one_signal()) == {"type": "order.created"}
