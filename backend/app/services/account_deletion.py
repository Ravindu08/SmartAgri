"""Deleting an account.

A user asks, waits GRACE_DAYS (and may change their mind), then the nightly job
deletes. An admin deletes at once. Neither is allowed while the account has an
open order, so the other side never loses a running transaction.

Finished orders stay readable for the other side: an account with orders is not
removed but emptied and renamed to DELETED_NAME, and its listings that have
orders are kept as archived shells. An account without orders is removed.
The text the person typed on those orders (notes, messages, review comments) is
erased; items, quantities, prices, dates and star scores stay. Feedback the person
sent to the admins is deleted, with the replies to it.
"""

import logging
import os
from collections.abc import Callable
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.models.activity import Feedback, UserActivity
from app.models.alert import AlertLog
from app.models.cultivation import CultivationSession, CultivationTask
from app.models.farm import Farm
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceListingStatus,
    MarketplaceNegotiationMessage,
    MarketplaceOrder,
)
from app.models.marketplace import MarketplaceOrderStatus as OrderStatus
from app.models.notification import Notification
from app.models.rating import Rating
from app.models.refresh_token import RefreshToken
from app.models.user import DELETION_GRACE_DAYS, User, UserRole
from app.utils import image_storage

logger = logging.getLogger(__name__)

DELETED_NAME = "Deleted user"
# Stored in place of a chat message; the screen translates it (utils/labels.ts).
REMOVED_MESSAGE = "Message removed"
# A bell item is saved in the same request as the thing it reports.
_SAME_REQUEST = timedelta(seconds=5)
OPEN_ORDER_STATUSES = (OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.DELIVERED)


class OpenOrdersError(Exception):
    def __init__(self, count: int):
        super().__init__(f"{count} open order(s)")
        self.count = count


def _lock_user(db: Session, user_id: int) -> User | None:
    return db.execute(
        select(User)
        .where(User.id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()


def _lock_listings(db: Session, user_id: int) -> list[MarketplaceListing]:
    return list(
        db.execute(
            select(MarketplaceListing)
            .where(MarketplaceListing.owner_id == user_id)
            .with_for_update(of=MarketplaceListing)
            .execution_options(populate_existing=True)
        )
        .scalars()
        .all()
    )


def _orders_of(user_id: int):
    return (MarketplaceOrder.buyer_id == user_id) | (MarketplaceOrder.seller_id == user_id)


def open_order_count(db: Session, user_id: int) -> int:
    return db.execute(
        select(func.count(MarketplaceOrder.id)).where(
            _orders_of(user_id), MarketplaceOrder.status.in_(OPEN_ORDER_STATUSES)
        )
    ).scalar_one()


def request_deletion(db: Session, user_id: int) -> bool:
    """Start the grace period. False if it was already running. Commits.

    The row lock makes a new order for or by this user wait (see create_order),
    so none can slip in between the count and the flag.
    """
    user = _lock_user(db, user_id)
    count = open_order_count(db, user_id)
    if count:
        db.rollback()
        raise OpenOrdersError(count)
    if user.deletion_requested_at is not None:
        db.rollback()
        return False
    user.deletion_requested_at = datetime.now(timezone.utc)
    db.commit()
    return True


def keep_account(db: Session, user_id: int) -> None:
    user = _lock_user(db, user_id)
    user.deletion_requested_at = None
    db.commit()


def delete_account_now(
    db: Session, user_id: int, *, still_wanted: Callable[[User], bool] | None = None
) -> list[str]:
    """Delete one account. The caller commits, then passes the returned photo
    paths to remove_unused_photos.

    `still_wanted` is asked again once the row is locked, so a user who has just
    cancelled (or just verified) is left alone.
    """
    # Listings first, then the user: the same order as create_order, so the two
    # cannot deadlock. Read again once the user is locked, for one added meanwhile.
    _lock_listings(db, user_id)
    user = _lock_user(db, user_id)
    if user is None or user.deleted_at is not None:
        return []
    if still_wanted is not None and not still_wanted(user):
        return []
    count = open_order_count(db, user_id)
    if count:
        raise OpenOrdersError(count)
    listings = _lock_listings(db, user_id)

    photos = [user.profile_image]
    photos += [listing.image for listing in listings]
    photos += db.execute(select(Farm.image_data).where(Farm.owner_id == user_id)).scalars().all()
    session_ids = select(CultivationSession.id).where(CultivationSession.user_id == user_id)
    photos += (
        db.execute(select(CultivationTask.photo).where(CultivationTask.session_id.in_(session_ids)))
        .scalars()
        .all()
    )

    ordered = set(
        db.execute(select(MarketplaceOrder.listing_id).where(_orders_of(user_id))).scalars().all()
    )
    for listing in listings:
        if listing.id in ordered:
            listing.status = MarketplaceListingStatus.ARCHIVED
            listing.image = listing.description = listing.location = None
        else:
            db.delete(listing)
    db.flush()

    db.execute(delete(CultivationTask).where(CultivationTask.session_id.in_(session_ids)))
    db.execute(delete(CultivationSession).where(CultivationSession.user_id == user_id))
    db.execute(delete(Farm).where(Farm.owner_id == user_id))  # crops cascade from farms
    for model in (Notification, AlertLog, RefreshToken):
        db.execute(delete(model).where(model.user_id == user_id))

    # The activity log stays, without the person's address in it.
    for entry in db.execute(
        select(UserActivity).where(
            (UserActivity.user_id == user_id) | (UserActivity.actor_id == user_id)
        )
    ).scalars():
        if entry.details:
            entry.details = entry.details.replace(user.email, DELETED_NAME)
        if entry.user_id == user_id:
            entry.user_id = None
        if entry.actor_id == user_id:
            entry.actor_id = None
    db.execute(delete(Feedback).where(Feedback.user_id == user_id))

    if db.execute(select(MarketplaceOrder.id).where(_orders_of(user_id)).limit(1)).first():
        _erase_typed_text(db, user_id)
        _anonymise(user)
    else:
        db.delete(user)
    return [path for path in photos if path]


def _bell_for(db: Session, user_id: int, kind: str, when: datetime) -> Notification | None:
    """The first bell of this kind saved at or just after `when`. Only that one: another
    person's order, placed seconds later, has a bell of the same kind."""
    return db.execute(
        select(Notification)
        .where(
            Notification.user_id == user_id,
            Notification.type == kind,
            Notification.created_at.between(when, when + _SAME_REQUEST),
        )
        .order_by(Notification.created_at, Notification.id)
        .limit(1)
    ).scalar_one_or_none()


def _erase_typed_text(db: Session, user_id: int) -> None:
    """Blank what this person typed on the orders that stay, and take their name and
    words out of the other side's bell. Bells are found by time, not by name: the
    person may have renamed themselves since."""
    for order in db.execute(select(MarketplaceOrder).where(_orders_of(user_id))).scalars():
        if order.seller_id == user_id:
            order.seller_note = None
        if order.buyer_id != user_id:
            continue
        order.buyer_note = None
        for kind, marker, when in (
            ("order_created", " wants to buy ", order.created_at),
            ("payment_received", " has paid for this order.", order.paid_at),
        ):
            bell = _bell_for(db, order.seller_id, kind, when) if when else None
            if bell is None:
                continue
            _, found, rest = (bell.body or "").rpartition(marker)
            if found:
                bell.body = DELETED_NAME + found + rest

    for rating in db.execute(select(Rating).where(Rating.rater_id == user_id)).scalars():
        if rating.comment:
            # The bell holds a copy of the comment, saved in the same request.
            db.execute(
                update(Notification)
                .where(
                    Notification.user_id == rating.ratee_id,
                    Notification.type == "rating_received",
                    Notification.body == rating.comment,
                    Notification.created_at.between(
                        rating.created_at - _SAME_REQUEST, rating.created_at + _SAME_REQUEST
                    ),
                )
                .values(body="")
            )
        rating.comment = None

    db.execute(
        update(MarketplaceNegotiationMessage)
        .where(MarketplaceNegotiationMessage.sender_id == user_id)
        .values(message=REMOVED_MESSAGE)
    )


def _anonymise(user: User) -> None:
    user.full_name = DELETED_NAME
    user.email = f"deleted-{user.id}@deleted.invalid"
    # Not a hash of any scheme, so no password can match it.
    user.hashed_password = "!deleted"  # allow-secret
    # Whoever asked to be deleted is a guest again. The row only stays so the other side
    # of a finished order keeps its history: it cannot sign in (deleted_at, suspended,
    # no password), and the role column needs some value.
    user.role = UserRole.TRADER
    user.roles = []
    user.phone_number = user.profile_image = None
    user.pending_email = None
    user.email_verification_token = user.email_code_expires = None
    user.reset_token = user.reset_token_expires = None
    user.is_verified = False
    user.is_suspended = True
    user.token_version += 1
    user.deletion_requested_at = None
    user.deleted_at = datetime.now(timezone.utc)


# The client may send any stored path with a listing or task, so a photo is only
# removed once no row anywhere points at it.
_PHOTO_COLUMNS = (
    User.profile_image,
    MarketplaceListing.image,
    Farm.image_data,
    CultivationTask.photo,
)


def remove_unused_photos(db: Session, paths: list[str]) -> None:
    for path in set(paths):
        if not image_storage.is_stored_path(path):
            continue
        if any(
            db.execute(select(column).where(column == path).limit(1)).first()
            for column in _PHOTO_COLUMNS
        ):
            continue
        try:
            (image_storage.UPLOAD_DIR / path.rsplit("/", 1)[1]).unlink(missing_ok=True)
        except OSError:
            logger.warning("could not remove photo %s", path, exc_info=True)


def delete_and_clean(
    db: Session, user_id: int, *, still_wanted: Callable[[User], bool] | None = None
) -> bool:
    """delete_account_now, commit, remove the photos. True if the account went."""
    photos = delete_account_now(db, user_id, still_wanted=still_wanted)
    user = db.get(User, user_id)
    gone = user is None or user in db.deleted or user.deleted_at is not None
    db.commit()
    remove_unused_photos(db, photos)
    return gone


def purge_due_accounts(db: Session) -> int:
    """Delete every account whose grace period is over. Safe to run twice."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=DELETION_GRACE_DAYS)
    due = select(User.id).where(User.deletion_requested_at <= cutoff, User.deleted_at.is_(None))

    def still_due(user: User) -> bool:
        asked = user.deletion_requested_at
        if asked is None:
            return False
        if asked.tzinfo is None:  # SQLite in tests drops the zone
            asked = asked.replace(tzinfo=timezone.utc)
        return asked <= cutoff

    purged = 0
    for user_id in db.execute(due).scalars().all():
        try:
            purged += delete_and_clean(db, user_id, still_wanted=still_due)
        except OpenOrdersError as exc:
            db.rollback()
            logger.warning("account id=%s not deleted: %s", user_id, exc)
        except Exception:
            db.rollback()
            logger.exception("account id=%s could not be deleted", user_id)
    return purged


def purge_if_no_worker(db: Session) -> None:
    """Without Redis there is no nightly job, so the web process does it."""
    if not os.getenv("REDIS_URL"):
        purge_due_accounts(db)
