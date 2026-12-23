from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceListingStatus,
    MarketplaceNegotiationMessage,
    MarketplaceOrder,
    MarketplaceOrderStatus,
    OrderPaymentStatus,
)
from app.models.user import User, UserRole
from app.schemas.marketplace import (
    MAX_ORDER_TOTAL,
    MarketplaceListingCreate,
    MarketplaceListingUpdate,
    MarketplaceNegotiationCreate,
    MarketplaceOrderCreate,
    MarketplaceOrderStatusUpdate,
)
from app.services.email import send_order_event_email
from app.services.email_queue import dispatch_email
from app.services.notification_service import create_notification
from app.utils.image_storage import store_image as _store_image
from app.utils.numbers import plain_number, to_money, to_quantity


def create_listing(
    db: Session, listing_in: MarketplaceListingCreate, owner_id: int
) -> MarketplaceListing:
    listing = MarketplaceListing(
        owner_id=owner_id,
        crop_name=listing_in.crop_name,
        crop_type=listing_in.crop_type,
        quantity=to_quantity(listing_in.quantity),
        unit=listing_in.unit,
        price_per_unit=to_money(listing_in.price_per_unit),
        description=listing_in.description,
        location=listing_in.location,
        image=_store_image(listing_in.image),
        listing_type=listing_in.listing_type,
        status=listing_in.status,
    )
    db.add(listing)
    db.commit()
    db.refresh(listing)
    return listing


def get_listing(db: Session, listing_id: UUID) -> MarketplaceListing | None:
    return db.execute(
        select(MarketplaceListing).where(MarketplaceListing.id == listing_id)
    ).scalar_one_or_none()


def check_order_total(amount: float | Decimal, price: float | Decimal) -> None:
    """Refuse a total the payment column cannot hold, before anything is saved."""
    if Decimal(str(amount)) * Decimal(str(price)) > Decimal(str(MAX_ORDER_TOTAL)):
        raise ValueError("This order's total is too large. Lower the quantity or the price.")


def get_visible_listing(
    db: Session, listing_id: UUID, viewer: User | None
) -> MarketplaceListing | None:
    """The listing, if this viewer may open it by its link.

    Anyone may open what the marketplace offers. A listing that is sold,
    archived (by its owner or an admin) or belongs to a suspended or leaving
    seller opens only for its owner and for admins; everyone else gets "not found".
    """
    listing = get_listing(db, listing_id)
    if listing is None:
        return None
    if viewer is not None and (viewer.id == listing.owner_id or viewer.role == UserRole.ADMIN):
        return listing
    offered = db.execute(
        visible_listings().where(MarketplaceListing.id == listing_id)
    ).scalar_one_or_none()
    return listing if offered is not None else None


def get_listing_for_owner(
    db: Session, listing_id: UUID, owner_id: int, *, lock: bool = False
) -> MarketplaceListing | None:
    q = select(MarketplaceListing).where(
        MarketplaceListing.id == listing_id, MarketplaceListing.owner_id == owner_id
    )
    if lock:
        # The lock create_order takes, so no order can arrive while a delete is decided.
        q = q.with_for_update(of=MarketplaceListing)
    return db.execute(q).scalar_one_or_none()


def visible_listings():
    """What the marketplace offers: active listings of sellers who can answer."""
    # A suspended seller cannot answer requests, so their listings are not offered.
    return (
        select(MarketplaceListing)
        .join(User, User.id == MarketplaceListing.owner_id)
        .where(
            MarketplaceListing.status == MarketplaceListingStatus.ACTIVE,
            User.is_suspended.is_(False),
            User.deletion_requested_at.is_(None),
        )
    )


def orders_link(order: MarketplaceOrder, user_id: int) -> str:
    """Where a notification about this order should take the given party."""
    if user_id == order.buyer_id:
        return "/trader/orders" if order.listing_type == "crop" else "/marketplace?tab=purchases"
    return "/marketplace?tab=incoming"


def _contains(text: str) -> str:
    """A LIKE pattern for "contains text", where % and _ in the text are plain characters."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def list_active_listings(
    db: Session,
    *,
    search: Optional[str] = None,
    crop_type: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    district: Optional[str] = None,
    listing_type: Optional[str] = None,
    sort: str = "newest",
    limit: int = 24,
    offset: int = 0,
) -> list[MarketplaceListing]:
    q = visible_listings()
    if listing_type:
        q = q.where(MarketplaceListing.listing_type == listing_type)
    if search:
        q = q.where(MarketplaceListing.crop_name.ilike(_contains(search), escape="\\"))
    if crop_type:
        q = q.where(MarketplaceListing.crop_type.ilike(_contains(crop_type), escape="\\"))
    if min_price is not None:
        q = q.where(MarketplaceListing.price_per_unit >= min_price)
    if max_price is not None:
        q = q.where(MarketplaceListing.price_per_unit <= max_price)
    if district:
        q = q.where(MarketplaceListing.location.ilike(_contains(district), escape="\\"))
    # id breaks ties, so a page never repeats or skips a listing created in the same instant.
    order = {
        "price_asc": MarketplaceListing.price_per_unit.asc(),
        "price_desc": MarketplaceListing.price_per_unit.desc(),
    }.get(sort, MarketplaceListing.created_at.desc())
    q = q.order_by(order, MarketplaceListing.created_at.desc(), MarketplaceListing.id)
    q = q.limit(limit).offset(offset)
    return db.execute(q).scalars().all()


def list_owner_listings(db: Session, owner_id: int) -> list[MarketplaceListing]:
    return (
        db.execute(
            select(MarketplaceListing)
            .where(MarketplaceListing.owner_id == owner_id)
            .order_by(MarketplaceListing.created_at.desc())
        )
        .scalars()
        .all()
    )


# The only listing columns that may be cleared; an explicit null for any other
# field is ignored rather than violating its NOT NULL constraint.
_NULLABLE_LISTING_FIELDS = {"description", "location", "image"}


class ListingLockedError(Exception):
    """The owner tried to restore a listing an admin archived."""


def update_listing(
    db: Session, listing: MarketplaceListing, listing_in: MarketplaceListingUpdate
) -> MarketplaceListing:
    if listing.archived_by_admin and listing_in.status not in (
        None,
        MarketplaceListingStatus.ARCHIVED,
    ):
        raise ListingLockedError("An admin archived this listing, so it cannot be restored")
    for field in listing_in.model_fields_set:
        value = getattr(listing_in, field)
        if value is None and field not in _NULLABLE_LISTING_FIELDS:
            continue
        if field == "image":
            value = _store_image(value)
        setattr(listing, field, value)
    db.add(listing)
    db.commit()
    db.refresh(listing)
    return listing


def listing_has_orders(db: Session, listing_id: UUID) -> bool:
    return bool(
        db.execute(
            select(func.count(MarketplaceOrder.id)).where(MarketplaceOrder.listing_id == listing_id)
        ).scalar()
    )


def delete_listing(db: Session, listing: MarketplaceListing) -> None:
    db.delete(listing)
    db.commit()


def create_order(db: Session, order_in: MarketplaceOrderCreate, buyer_id: int) -> MarketplaceOrder:
    # Row lock: two buyers ordering at the same moment would otherwise both
    # read the same quantity and oversell it.
    listing = db.execute(
        select(MarketplaceListing)
        .where(MarketplaceListing.id == order_in.listing_id)
        .with_for_update(of=MarketplaceListing)
    ).scalar_one_or_none()
    if listing is None:
        raise ValueError("Listing not found")
    if listing.status != MarketplaceListingStatus.ACTIVE or (
        listing.owner is not None and listing.owner.is_suspended
    ):
        raise ValueError("Listing is not available")
    # Shared lock on both accounts: a deletion being asked for or carried out at
    # this moment finishes first, and is seen here.
    parties = {
        user.id: user
        for user in db.execute(
            select(User)
            .where(User.id.in_([buyer_id, listing.owner_id]))
            .order_by(User.id)
            .with_for_update(read=True)
            .execution_options(populate_existing=True)
        ).scalars()
    }
    buyer, seller = parties.get(buyer_id), parties.get(listing.owner_id)
    # Read again under the lock: a suspension may have landed since the checks above.
    if buyer is not None and buyer.is_suspended:
        raise ValueError("Your account is suspended")
    if seller is None or seller.is_suspended or seller.deletion_requested_at or seller.deleted_at:
        raise ValueError("Listing is not available")
    if buyer is None or buyer.deletion_requested_at or buyer.deleted_at:
        raise ValueError("You cannot order while your account is set to be deleted")
    wanted = to_quantity(order_in.requested_quantity)
    if wanted > listing.quantity:
        raise ValueError(
            "Requested quantity exceeds available stock "
            f"({plain_number(listing.quantity)} {listing.unit} left)"
        )

    offer = to_money(order_in.proposed_price) if order_in.proposed_price else None
    check_order_total(wanted, offer or listing.price_per_unit)

    # Deduct quantity immediately so concurrent orders cannot over-commit stock
    listing.quantity -= wanted
    if listing.quantity <= 0:
        listing.status = MarketplaceListingStatus.SOLD
    db.add(listing)

    order = MarketplaceOrder(
        listing_id=listing.id,
        buyer_id=buyer_id,
        seller_id=listing.owner_id,
        requested_quantity=wanted,
        # An order without an offer takes the price on the listing now, so the
        # seller cannot raise it before confirming.
        proposed_price=offer or listing.price_per_unit,
        buyer_note=order_in.buyer_note,
        status=MarketplaceOrderStatus.PENDING,
    )
    db.add(order)
    if order_in.buyer_note:
        # The note written with the request opens the negotiation thread;
        # otherwise the seller would never see it.
        db.flush()
        db.add(
            MarketplaceNegotiationMessage(
                order_id=order.id,
                sender_id=buyer_id,
                message=order_in.buyer_note,
                proposed_price=offer,
            )
        )
    db.commit()
    db.refresh(order)
    return order


def get_order(db: Session, order_id: UUID, *, lock: bool = False) -> MarketplaceOrder | None:
    q = select(MarketplaceOrder).where(MarketplaceOrder.id == order_id)
    if lock:
        # Row lock for anything that changes status or payment: two requests
        # arriving together would otherwise both pass the same state check
        # (restoring stock twice, or recording two payments).
        q = q.with_for_update(of=MarketplaceOrder)
    return db.execute(q).scalar_one_or_none()


def restore_order_stock(db: Session, order: MarketplaceOrder) -> None:
    """Give an order's quantity back to its listing.

    Only a listing that was marked Sold because stock ran out goes back on
    sale: it is Sold with nothing left. One the seller marked Sold while stock
    remained stays Sold, and one the seller or an admin archived stays archived.
    """
    listing = order.listing
    if listing is None:
        return
    # Re-read under a row lock: a new order may have changed the quantity since
    # the listing was loaded. The flush keeps changes this transaction has made.
    db.flush()
    db.refresh(listing, with_for_update={"of": MarketplaceListing})
    ran_out = listing.status == MarketplaceListingStatus.SOLD and listing.quantity <= 0
    listing.quantity += order.requested_quantity
    if ran_out:
        listing.status = MarketplaceListingStatus.ACTIVE
    db.add(listing)


PENDING_ORDER_MAX_AGE_DAYS = 7


def order_last_activity():
    """SQL for when an order was last talked about: its newest message, else its creation."""
    newest = (
        select(func.max(MarketplaceNegotiationMessage.created_at))
        .where(MarketplaceNegotiationMessage.order_id == MarketplaceOrder.id)
        .correlate(MarketplaceOrder)
        .scalar_subquery()
    )
    return func.coalesce(newest, MarketplaceOrder.created_at)


def _announce_and_commit(
    db: Session,
    order: MarketplaceOrder,
    users: list[User],
    event: str,
    label: str,
    send: Callable,
) -> None:
    """Save the bell items with the change in hand, commit, then send the e-mails."""
    mails = []
    for user in users:
        link = orders_link(order, user.id)
        create_notification(
            db,
            user_id=user.id,
            type=event,
            title=f"{label} — {order.listing_name}",
            link=link,
        )
        mails.append((user.email, user.full_name, event, order.listing_name, link, user.language))
    db.commit()
    for mail in mails:
        send(send_order_event_email, *mail)


def expire_stale_pending_orders(db: Session, send: Callable = dispatch_email) -> int:
    """Cancel Pending orders with no activity for a week, free their stock and tell both sides.

    Runs hourly in the worker (app/tasks/orders.py) and, for servers without one,
    whenever a user lists their orders. Each order is locked and checked again
    before it is cancelled, so two runs at once cannot restore stock twice, and
    an order the seller is confirming right now is left alone. `send` takes an
    e-mail function and its arguments; a web request passes one that sends after
    the response. Returns how many were cancelled.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=PENDING_ORDER_MAX_AGE_DAYS)
    pending = MarketplaceOrder.status == MarketplaceOrderStatus.PENDING
    quiet = order_last_activity() < cutoff
    stale_ids = db.execute(select(MarketplaceOrder.id).where(pending, quiet)).scalars().all()
    expired = 0
    for order_id in stale_ids:
        order = db.execute(
            select(MarketplaceOrder)
            .where(MarketplaceOrder.id == order_id, pending)
            .with_for_update(of=MarketplaceOrder, skip_locked=True)
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()
        if order is None:  # someone else is changing it, or already has
            continue
        # A new statement once the row is locked, so a message just sent is seen.
        if not db.execute(
            select(MarketplaceOrder.id).where(MarketplaceOrder.id == order_id, quiet)
        ).first():
            db.commit()
            continue
        order.status = MarketplaceOrderStatus.CANCELLED
        order.seller_note = (
            (order.seller_note + " ") if order.seller_note else ""
        ) + f"[Auto-cancelled: no activity for {PENDING_ORDER_MAX_AGE_DAYS} days]"
        restore_order_stock(db, order)
        # One order at a time: short locks, and one failure stops only itself.
        _announce_and_commit(
            db, order, [order.buyer, order.seller], "order_expired", "Order Expired", send
        )
        expired += 1
    return expired


def cancel_pending_orders_of(db: Session, user_id: int, send: Callable = dispatch_email) -> int:
    """For a suspended account: cancel its Pending orders, as buyer or seller, so no
    stock stays held for them, and tell the other side. Call after the suspension is
    committed: create_order then refuses this account, and no user row is held while
    a listing is locked, so the two cannot deadlock. One order per transaction."""
    mine = ((MarketplaceOrder.buyer_id == user_id) | (MarketplaceOrder.seller_id == user_id)) & (
        MarketplaceOrder.status == MarketplaceOrderStatus.PENDING
    )
    ids = db.execute(select(MarketplaceOrder.id).where(mine)).scalars().all()
    cancelled = 0
    for order_id in ids:
        order = db.execute(
            select(MarketplaceOrder)
            .where(MarketplaceOrder.id == order_id, mine)
            .with_for_update(of=MarketplaceOrder)
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()
        if order is None:  # confirmed or closed meanwhile
            db.commit()
            continue
        order.status = MarketplaceOrderStatus.CANCELLED
        restore_order_stock(db, order)
        other = order.seller if order.buyer_id == user_id else order.buyer
        _announce_and_commit(db, order, [other], "order_cancelled", "Order Cancelled", send)
        cancelled += 1
    return cancelled


def list_orders_for_user(
    db: Session, user_id: int, send: Callable = dispatch_email
) -> list[MarketplaceOrder]:
    expire_stale_pending_orders(db, send)
    return (
        db.execute(
            select(MarketplaceOrder)
            .where((MarketplaceOrder.buyer_id == user_id) | (MarketplaceOrder.seller_id == user_id))
            .order_by(MarketplaceOrder.created_at.desc())
        )
        .scalars()
        .all()
    )


def update_order_status(
    db: Session,
    order: MarketplaceOrder,
    payload: MarketplaceOrderStatusUpdate,
) -> MarketplaceOrder:
    current_status = order.status
    new_status = payload.status

    allowed_transitions = {
        MarketplaceOrderStatus.PENDING: {
            MarketplaceOrderStatus.CONFIRMED,
            MarketplaceOrderStatus.REJECTED,
            MarketplaceOrderStatus.CANCELLED,
        },
        MarketplaceOrderStatus.CONFIRMED: {
            MarketplaceOrderStatus.DELIVERED,
            MarketplaceOrderStatus.CANCELLED,
        },
        MarketplaceOrderStatus.DELIVERED: {MarketplaceOrderStatus.COMPLETED},
    }

    # A repeat of the current status is rejected too: letting it through would
    # re-run the side effects below (restoring stock again, re-pricing a paid order).
    if new_status == current_status:
        raise ValueError(f"Order is already {current_status.value}")
    if new_status not in allowed_transitions.get(current_status, set()):
        raise ValueError("Invalid status transition")

    if (
        new_status == MarketplaceOrderStatus.CANCELLED
        and order.payment_status == OrderPaymentStatus.PAID
    ):
        raise ValueError("A paid order cannot be cancelled")

    if (
        new_status == MarketplaceOrderStatus.DELIVERED
        and order.payment_status != OrderPaymentStatus.PAID
    ):
        raise ValueError("Payment required before order can be marked as delivered")

    # A price given with a status change would skip the buyer's agreement.
    if payload.counter_offer_price is not None:
        raise ValueError("Send a counter-offer in the order's notes, so the buyer can accept it")

    order.status = new_status
    if payload.seller_note is not None:
        order.seller_note = payload.seller_note

    if new_status == MarketplaceOrderStatus.CONFIRMED:
        order.accepted_at = datetime.now(timezone.utc)
        # A counter-offer reaches this point only when the buyer accepted it
        # (checked in the router). Otherwise: buyer's price, then listing price.
        order.agreed_price = (
            order.counter_offer_price or order.proposed_price or order.listing.price_per_unit
        )
        # Quantity was already deducted at order-placement; no listing status change needed
    elif new_status == MarketplaceOrderStatus.REJECTED:
        # Restore the deducted quantity and re-activate the listing if it was marked sold
        restore_order_stock(db, order)
    elif new_status == MarketplaceOrderStatus.DELIVERED:
        order.delivered_at = datetime.now(timezone.utc)
    elif new_status == MarketplaceOrderStatus.COMPLETED:
        order.completed_at = datetime.now(timezone.utc)
        # Mark the listing SOLD only if no stock remains; otherwise it stays active
        if order.listing.status == MarketplaceListingStatus.ACTIVE and order.listing.quantity <= 0:
            order.listing.status = MarketplaceListingStatus.SOLD
    elif new_status == MarketplaceOrderStatus.CANCELLED:
        # Restore quantity for any cancellation (Pending or Confirmed)
        restore_order_stock(db, order)

    db.add(order)
    db.commit()
    db.refresh(order)
    return order


def add_negotiation(
    db: Session,
    order: MarketplaceOrder,
    message: MarketplaceNegotiationCreate,
    sender_role: str,
    sender_id: int,
) -> MarketplaceOrder:
    if order.status not in (MarketplaceOrderStatus.PENDING, MarketplaceOrderStatus.CONFIRMED):
        raise ValueError("This order is closed, so no more notes can be added")
    # The price is fixed once the seller confirms; a later offer would change
    # what the order shows without changing what is charged.
    if message.proposed_price is not None and order.status != MarketplaceOrderStatus.PENDING:
        raise ValueError("The price can only be negotiated while the order is pending")

    if message.proposed_price is not None:
        check_order_total(order.requested_quantity, message.proposed_price)

    # Denormalized "current offer" snapshot on the order — this is what
    # update_order_status reads when confirming, so it must stay in sync.
    if sender_role == "Trader":
        order.buyer_note = message.message
        if message.proposed_price is not None:
            order.proposed_price = message.proposed_price
            order.counter_offer_price = None  # a new price from the buyer replaces the open offer
    else:
        order.seller_note = message.message
        if message.proposed_price is not None:
            order.counter_offer_price = message.proposed_price
    db.add(order)

    # Immutable thread entry — never overwritten, so history survives.
    db.add(
        MarketplaceNegotiationMessage(
            order_id=order.id,
            sender_id=sender_id,
            message=message.message,
            proposed_price=message.proposed_price,
        )
    )
    db.commit()
    db.refresh(order)
    return order


def list_negotiation_messages(db: Session, order_id: UUID) -> list[MarketplaceNegotiationMessage]:
    return (
        db.execute(
            select(MarketplaceNegotiationMessage)
            .where(MarketplaceNegotiationMessage.order_id == order_id)
            .order_by(MarketplaceNegotiationMessage.created_at.asc())
        )
        .scalars()
        .all()
    )
