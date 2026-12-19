"""The nightly clean-up (app/tasks/cleanup.py)."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, exists, select, update
from sqlalchemy.orm import Session

from app.models.alert import AlertLog
from app.models.cultivation import CultivationSession
from app.models.farm import Farm
from app.models.marketplace import MarketplaceListing, MarketplaceOrder
from app.models.notification import Notification
from app.models.refresh_token import RefreshToken
from app.models.user import User, UserRole
from app.services import account_deletion

UNVERIFIED_MAX_AGE_DAYS = 7
READ_NOTIFICATION_DAYS = 90
NOTIFICATION_DAYS = 365


def _owns_nothing(db: Session, user_id: int) -> bool:
    return not any(
        db.execute(select(exists().where(condition))).scalar()
        for condition in (
            Farm.owner_id == user_id,
            MarketplaceListing.owner_id == user_id,
            (MarketplaceOrder.buyer_id == user_id) | (MarketplaceOrder.seller_id == user_id),
            CultivationSession.user_id == str(user_id),
        )
    )


def remove_unverified_accounts(db: Session) -> int:
    """Sign-ups whose e-mail was never confirmed, so the address can be used again."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=UNVERIFIED_MAX_AGE_DAYS)
    stale = (
        User.is_verified.is_(False),
        User.is_suspended.is_(False),
        User.deleted_at.is_(None),
        User.role != UserRole.ADMIN,
        User.created_at < cutoff,
    )

    def still_unwanted(user: User) -> bool:
        return not user.is_verified and not user.is_main_admin and _owns_nothing(db, user.id)

    removed = 0
    for user_id in db.execute(select(User.id).where(*stale)).scalars().all():
        removed += account_deletion.delete_and_clean(db, user_id, still_wanted=still_unwanted)
    return removed


def clear_expired_secrets(db: Session) -> None:
    now = datetime.now(timezone.utc)
    # A day's slack, so someone who is a little late still hears "expired".
    old = now - timedelta(days=1)
    db.execute(
        update(User)
        .where(User.reset_token_expires < old)
        .values(reset_token=None, reset_token_expires=None)
    )
    db.execute(
        update(User)
        .where(User.email_code_expires < old)
        .values(email_verification_token=None, email_code_expires=None, code_failed_attempts=0)
    )
    db.execute(delete(RefreshToken).where(RefreshToken.expires_at < now))
    db.commit()


def prune_notifications(db: Session) -> int:
    now = datetime.now(timezone.utc)
    result = db.execute(
        delete(Notification).where(
            (Notification.created_at < now - timedelta(days=NOTIFICATION_DAYS))
            | (
                Notification.is_read.is_(True)
                & (Notification.created_at < now - timedelta(days=READ_NOTIFICATION_DAYS))
            )
        )
    )
    # The "already sent" marks are only needed while a spell or order can still repeat.
    db.execute(
        delete(AlertLog).where(AlertLog.created_at < now - timedelta(days=NOTIFICATION_DAYS))
    )
    db.commit()
    return result.rowcount


def run(db: Session) -> dict[str, int]:
    deleted = account_deletion.purge_due_accounts(db)
    unverified = remove_unverified_accounts(db)
    clear_expired_secrets(db)
    return {
        "deleted_accounts": deleted,
        "unverified_accounts": unverified,
        "notifications": prune_notifications(db),
    }
