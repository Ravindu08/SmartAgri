"""Turns saved changes into live updates, for every caller at once.

Routers, services and jobs just save. These session hooks note what changed and,
only after the commit succeeds, signal the people it concerns. Importing this
module is what switches them on (app/main.py and the Celery `include` list).

Statements that bypass the ORM (update(), delete()) are not seen. The pages'
slow polling covers those.
"""

import logging

from sqlalchemy import event, inspect, select
from sqlalchemy.orm import Session

from app import models  # noqa: F401 — relationships need every model registered
from app.core.live import ADMINS, publish, user_target
from app.models.job_run import JobRun
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceNegotiationMessage,
    MarketplaceOrder,
    MarketplaceOrderStatus,
)
from app.models.notification import Notification
from app.models.user import User

logger = logging.getLogger(__name__)

_PENDING = "live_signals"

# Who a listing change matters to, besides its owner: buyers still waiting on it.
_OPEN = (
    MarketplaceOrderStatus.PENDING,
    MarketplaceOrderStatus.CONFIRMED,
    MarketplaceOrderStatus.DELIVERED,
)
# A change to any of these can end a person's right to an open socket.
_ACCESS = ("is_suspended", "deleted_at", "token_version", "must_change_password", "role")


def _signals(session: Session, obj: object, change: str) -> list[tuple[str, str]]:
    if isinstance(obj, Notification):
        if change != "new":
            return []
        return [(user_target(obj.user_id), "notification.created")]
    if isinstance(obj, MarketplaceOrder):
        kind = "order.created" if change == "new" else "order.status_changed"
        return [(user_target(uid), kind) for uid in (obj.buyer_id, obj.seller_id)]
    if isinstance(obj, MarketplaceNegotiationMessage):
        row = session.execute(
            select(MarketplaceOrder.buyer_id, MarketplaceOrder.seller_id).where(
                MarketplaceOrder.id == obj.order_id
            )
        ).first()
        return [(user_target(uid), "negotiation.message") for uid in row or ()]
    if isinstance(obj, MarketplaceListing):
        buyers = session.execute(
            select(MarketplaceOrder.buyer_id).where(
                MarketplaceOrder.listing_id == obj.id, MarketplaceOrder.status.in_(_OPEN)
            )
        ).scalars()
        return [(user_target(uid), "listing.updated") for uid in {obj.owner_id, *buyers}]
    if isinstance(obj, JobRun):
        return [(ADMINS, "job.finished")] if obj.finished_at else []
    if isinstance(obj, User) and change != "new":
        state = inspect(obj)
        if change == "deleted" or any(state.attrs[a].history.has_changes() for a in _ACCESS):
            return [(user_target(obj.id), "session.check")]
    return []


@event.listens_for(Session, "after_flush")
def _collect(session: Session, flush_context) -> None:
    # new, dirty and deleted still hold this flush's objects here.
    changes = [(obj, "new") for obj in session.new]
    changes += [
        (obj, "changed")
        for obj in session.dirty
        if session.is_modified(obj, include_collections=False)
    ]
    changes += [(obj, "deleted") for obj in session.deleted]
    for obj, change in changes:
        try:
            found = _signals(session, obj, change)
        except Exception:  # saving matters more than telling anyone about it
            logger.warning("Could not note a live update", exc_info=True)
            continue
        if found:
            session.info.setdefault(_PENDING, set()).update(found)


@event.listens_for(Session, "after_commit")
def _send(session: Session) -> None:
    for target, message_type in sorted(session.info.pop(_PENDING, ())):
        publish(target, message_type)


@event.listens_for(Session, "after_transaction_end")
def _forget(session: Session, transaction) -> None:
    if transaction.parent is None:  # whatever was not committed never happened
        session.info.pop(_PENDING, None)
