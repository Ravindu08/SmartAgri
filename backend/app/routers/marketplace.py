from functools import partial
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db, get_optional_user, has_role
from app.core.limiter import limiter, scaled, user_or_ip
from app.models.marketplace import MarketplaceListing, MarketplaceOrderStatus
from app.models.rating import Rating
from app.models.user import User, UserRole
from app.schemas.marketplace import (
    MarketplaceListingCreate,
    MarketplaceListingRead,
    MarketplaceListingUpdate,
    MarketplaceNegotiationCreate,
    MarketplaceOrderCreate,
    MarketplaceOrderRead,
    MarketplaceOrderStatusUpdate,
    NegotiationMessageRead,
)
from app.services.email import send_order_event_email
from app.services.email_queue import queue_email
from app.services.marketplace_service import (
    ListingLockedError,
    add_negotiation,
    create_listing,
    create_order,
    delete_listing,
    get_listing,
    get_listing_for_owner,
    get_order,
    get_visible_listing,
    list_active_listings,
    list_negotiation_messages,
    list_orders_for_user,
    list_owner_listings,
    listing_has_orders,
    orders_link,
    update_listing,
    update_order_status,
)
from app.services.notification_service import create_notification
from app.utils.image_storage import ImageTooLargeError, InvalidImageError
from app.utils.numbers import plain_number, to_money

router = APIRouter(prefix="/api/marketplace", tags=["marketplace"])

# The marketplace has two sides. Land Owners sell crops and Traders buy them;
# Traders sell farm supplies ("product" listings) and Land Owners buy those.
_SELLER_ROLE = {"crop": UserRole.LAND_OWNER, "product": UserRole.TRADER}
_BUYER_ROLE = {"crop": UserRole.TRADER, "product": UserRole.LAND_OWNER}


def _require_role(user: User, role: UserRole) -> None:
    if not has_role(user, role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=f"{role.value} access required"
        )


def _attach_seller_ratings(
    db: Session, listings: list[MarketplaceListing]
) -> list[MarketplaceListing]:
    """Annotate each listing with the seller's average rating (one grouped query)."""
    owner_ids = {item.owner_id for item in listings}
    stats: dict[int, tuple[float, int]] = {}
    if owner_ids:
        rows = db.execute(
            select(Rating.ratee_id, func.avg(Rating.score), func.count(Rating.id))
            .where(Rating.ratee_id.in_(owner_ids))
            .group_by(Rating.ratee_id)
        ).all()
        stats = {row[0]: (round(float(row[1]), 1), row[2]) for row in rows}
    for listing in listings:
        rating = stats.get(listing.owner_id)
        listing.seller_rating = rating[0] if rating else None
        listing.seller_rating_count = rating[1] if rating else 0
    return listings


@router.get("/listings", response_model=list[MarketplaceListingRead])
def read_listings(
    search: Optional[str] = Query(default=None, max_length=100),
    crop_type: Optional[str] = Query(default=None, max_length=128),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    district: Optional[str] = Query(default=None, max_length=128),
    listing_type: Optional[Literal["crop", "product"]] = None,
    sort: Literal["newest", "price_asc", "price_desc"] = "newest",
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[MarketplaceListingRead]:
    listings = list_active_listings(
        db,
        search=search,
        crop_type=crop_type,
        min_price=min_price,
        max_price=max_price,
        district=district,
        listing_type=listing_type,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    return _attach_seller_ratings(db, listings)


@router.get("/listings/me", response_model=list[MarketplaceListingRead])
def read_my_listings(
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MarketplaceListingRead]:
    return list_owner_listings(db, owner_id=current_user.id)


@router.post(
    "/listings", response_model=MarketplaceListingRead, status_code=status.HTTP_201_CREATED
)
@limiter.limit(scaled("20/hour"), key_func=user_or_ip)
def create_listing_endpoint(
    request: Request,
    payload: MarketplaceListingCreate,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MarketplaceListingRead:
    _require_role(current_user, _SELLER_ROLE[payload.listing_type])
    try:
        return create_listing(db, payload, owner_id=current_user.id)
    except ImageTooLargeError as exc:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=str(exc)
        ) from exc
    except InvalidImageError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/listings/{listing_id}", response_model=MarketplaceListingRead)
def read_listing(
    listing_id: UUID,
    viewer: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> MarketplaceListingRead:
    listing = get_visible_listing(db, listing_id, viewer)
    if listing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Listing not found")
    return listing


@router.put("/listings/{listing_id}", response_model=MarketplaceListingRead)
def update_listing_endpoint(
    listing_id: UUID,
    payload: MarketplaceListingUpdate,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MarketplaceListingRead:
    listing = get_listing_for_owner(db, listing_id, current_user.id)
    if listing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Listing not found")
    try:
        return update_listing(db, listing, payload)
    except ListingLockedError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ImageTooLargeError as exc:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=str(exc)
        ) from exc
    except InvalidImageError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete("/listings/{listing_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_listing_endpoint(
    listing_id: UUID,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    listing = get_listing_for_owner(db, listing_id, current_user.id, lock=True)
    if listing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Listing not found")
    # Orders (and their payments) cascade-delete with the listing, which would
    # erase the buyer's order history and payment record.
    if listing_has_orders(db, listing.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This listing has orders and cannot be deleted. Archive it instead.",
        )
    delete_listing(db, listing)


@router.post("/orders", response_model=MarketplaceOrderRead, status_code=status.HTTP_201_CREATED)
@limiter.limit(scaled("30/hour"), key_func=user_or_ip)
def create_order_endpoint(
    request: Request,
    payload: MarketplaceOrderCreate,
    background_tasks: BackgroundTasks,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MarketplaceOrderRead:
    listing = get_listing(db, payload.listing_id)
    if listing is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Listing not found")
    _require_role(current_user, _BUYER_ROLE.get(listing.listing_type, UserRole.TRADER))
    if listing.owner_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot place an order on your own listing",
        )
    try:
        order = create_order(db, payload, buyer_id=current_user.id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    # Notify seller in-app + email
    create_notification(
        db,
        user_id=order.seller_id,
        type="order_created",
        title=f"New purchase request — {order.listing_name}",
        body=f"{order.buyer_name} wants to buy {plain_number(order.requested_quantity)} {order.unit}.",
        link="/marketplace?tab=incoming",
    )
    db.commit()
    # Sent after the response so a slow SMTP server doesn't stall the request.
    if order.seller and order.seller.email:
        queue_email(
            background_tasks,
            send_order_event_email,
            order.seller.email,
            order.seller_name,
            "order_created",
            order.listing_name,
            "/marketplace?tab=incoming",
            order.seller.language,
        )
    return order


def _attach_rated(db: Session, orders: list) -> list:
    """Mark the orders that already have a rating (one query for the whole list)."""
    ids = [o.id for o in orders]
    rated = (
        set(db.execute(select(Rating.order_id).where(Rating.order_id.in_(ids))).scalars())
        if ids
        else set()
    )
    for order in orders:
        order.rated = order.id in rated
    return orders


@router.get("/orders", response_model=list[MarketplaceOrderRead])
def read_orders(
    background_tasks: BackgroundTasks,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MarketplaceOrderRead]:
    send = partial(queue_email, background_tasks)
    return _attach_rated(db, list_orders_for_user(db, current_user.id, send))


@router.put("/orders/{order_id}/status", response_model=MarketplaceOrderRead)
def update_order_status_endpoint(
    order_id: UUID,
    payload: MarketplaceOrderStatusUpdate,
    background_tasks: BackgroundTasks,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MarketplaceOrderRead:
    order = get_order(db, order_id, lock=True)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if order.seller_id != current_user.id and order.buyer_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    # Only seller can confirm/reject/deliver; buyer can mark completed
    seller_only = {
        MarketplaceOrderStatus.CONFIRMED,
        MarketplaceOrderStatus.REJECTED,
        MarketplaceOrderStatus.DELIVERED,
    }
    # While a counter-offer is open, only the buyer can confirm: the seller cannot accept their own price.
    accepting_offer = (
        payload.status == MarketplaceOrderStatus.CONFIRMED
        and order.status == MarketplaceOrderStatus.PENDING
        and order.counter_offer_price is not None
    )
    if accepting_offer:
        if order.buyer_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Waiting for the buyer to accept your counter-offer",
            )
        if (
            payload.accepted_price is None
            or to_money(payload.accepted_price) != order.counter_offer_price
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The seller's offer has changed. Check the new price.",
            )
    elif payload.status in seller_only and order.seller_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Only the seller can perform this action"
        )
    if payload.status == MarketplaceOrderStatus.CONFIRMED and (
        order.buyer.is_suspended or order.seller.is_suspended
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This order cannot be confirmed because an account on it is suspended",
        )
    if payload.status == MarketplaceOrderStatus.COMPLETED and order.buyer_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Only the buyer can confirm completion"
        )
    # The counter-offer feeds the agreed price on confirmation, so a buyer must not be able to write it.
    if order.seller_id != current_user.id and (
        payload.seller_note is not None or payload.counter_offer_price is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the seller can set a seller note or counter-offer",
        )
    try:
        updated = update_order_status(db, order, payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    # Determine who to notify and with what event key
    new_status = payload.status
    event_map = {
        MarketplaceOrderStatus.CONFIRMED: (
            "order_confirmed",
            updated.buyer_id,
            updated.buyer_name,
            updated.buyer.email if updated.buyer else None,
        ),
        MarketplaceOrderStatus.REJECTED: (
            "order_rejected",
            updated.buyer_id,
            updated.buyer_name,
            updated.buyer.email if updated.buyer else None,
        ),
        MarketplaceOrderStatus.DELIVERED: (
            "order_delivered",
            updated.buyer_id,
            updated.buyer_name,
            updated.buyer.email if updated.buyer else None,
        ),
        MarketplaceOrderStatus.COMPLETED: (
            "order_completed",
            updated.seller_id,
            updated.seller_name,
            updated.seller.email if updated.seller else None,
        ),
    }
    # Either side can cancel, so the other one is told.
    other = updated.seller if current_user.id == updated.buyer_id else updated.buyer
    event_map[MarketplaceOrderStatus.CANCELLED] = (
        "order_cancelled",
        other.id,
        other.full_name,
        other.email,
    )
    if new_status in event_map:
        event_key, notify_user_id, notify_name, notify_email = event_map[new_status]
        email_event = event_key
        if accepting_offer:
            # The buyer did the confirming, so the seller is the one to tell.
            notify_user_id, notify_name = updated.seller_id, updated.seller_name
            notify_email = updated.seller.email if updated.seller else None
            email_event = "counter_accepted"
        recipient = updated.buyer if notify_user_id == updated.buyer_id else updated.seller
        notify_language = recipient.language if recipient else "en"
        label = new_status.value.replace("_", " ").title()
        notify_link = orders_link(updated, notify_user_id)
        create_notification(
            db,
            user_id=notify_user_id,
            type=event_key,
            title=f"Order {label} — {updated.listing_name}",
            link=notify_link,
        )
        db.commit()
        if notify_email:
            queue_email(
                background_tasks,
                send_order_event_email,
                notify_email,
                notify_name,
                email_event,
                updated.listing_name,
                notify_link,
                notify_language,
            )

    return updated


@router.post("/orders/{order_id}/negotiation", response_model=MarketplaceOrderRead)
@limiter.limit(scaled("60/hour"), key_func=user_or_ip)
def add_negotiation_endpoint(
    request: Request,
    order_id: UUID,
    payload: MarketplaceNegotiationCreate,
    background_tasks: BackgroundTasks,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MarketplaceOrderRead:
    order = get_order(db, order_id, lock=True)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if current_user.id not in {order.buyer_id, order.seller_id}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="You cannot negotiate this order"
        )
    sender_role = "Trader" if current_user.id == order.buyer_id else "Land Owner"
    try:
        updated = add_negotiation(db, order, payload, sender_role, sender_id=current_user.id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    # Tell the other side. A new price also goes by e-mail; a plain note only rings the
    # bell, so a chat does not fill an inbox. The text typed is not copied into either.
    from_seller = current_user.id == updated.seller_id
    recipient = updated.buyer if from_seller else updated.seller
    link = orders_link(updated, recipient.id)
    if from_seller and updated.status == MarketplaceOrderStatus.PENDING:
        link = (
            "/trader/requests" if updated.listing_type == "crop" else "/marketplace?tab=purchases"
        )
    if payload.proposed_price is None:
        event, label = "order_message", "New Message"
    elif from_seller:
        event, label = "counter_offer", "Counter-Offer"
    else:
        event, label = "new_offer", "New Offer"
    create_notification(
        db,
        user_id=recipient.id,
        type=event,
        title=f"{label} — {updated.listing_name}",
        link=link,
    )
    db.commit()
    if payload.proposed_price is not None:
        queue_email(
            background_tasks,
            send_order_event_email,
            recipient.email,
            recipient.full_name,
            event,
            updated.listing_name,
            link,
            recipient.language,
        )
    return updated


@router.get("/orders/{order_id}/negotiation", response_model=list[NegotiationMessageRead])
def list_negotiation_endpoint(
    order_id: UUID,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[NegotiationMessageRead]:
    order = get_order(db, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if current_user.id not in {order.buyer_id, order.seller_id}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="You cannot view this negotiation"
        )
    return list_negotiation_messages(db, order_id)


@router.get("/history", response_model=list[MarketplaceOrderRead])
def read_history(
    background_tasks: BackgroundTasks,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MarketplaceOrderRead]:
    send = partial(queue_email, background_tasks)
    return _attach_rated(db, list_orders_for_user(db, current_user.id, send))
