"""One door for the messages the app sends on its own: notify(db, user, event).

Each way of reaching a user is a channel. Live updates are not one: saving the
bell item is enough (app/services/live_events.py).
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.alert import AlertLog
from app.models.user import User
from app.services.email_queue import dispatch_email
from app.services.notification_service import create_notification


@dataclass(frozen=True)
class Bell:
    type: str
    title: str  # English; the screen translates it (frontend/src/utils/labels.ts)
    body: str
    link: str


@dataclass(frozen=True)
class Event:
    key: str  # the same key is never sent to the same user twice
    day: date  # today in Sri Lanka
    bell: Bell | None = None
    # (sender from app/services/email.py, its arguments after address, name)
    email: tuple[Callable, tuple] | None = None


class InAppChannel:
    """Saved in the same transaction as the "already sent" mark."""

    def stage(self, db: Session, user: User, event: Event) -> None:
        bell = event.bell
        create_notification(
            db, user_id=user.id, type=bell.type, title=bell.title, body=bell.body, link=bell.link
        )

    def deliver(self, user: User, event: Event) -> None:
        pass


class EmailChannel:
    """Sent after the commit, so a failed save never leaves a mail behind."""

    def stage(self, db: Session, user: User, event: Event) -> None:
        pass

    def deliver(self, user: User, event: Event) -> None:
        send_func, args = event.email
        dispatch_email(send_func, user.email, user.full_name, *args, user.language)


def _channels_for(user: User, event: Event) -> list:
    channels = []
    if event.bell:
        channels.append(InAppChannel())
    if event.email and user.email_alerts:
        channels.append(EmailChannel())
    return channels


def notify(db: Session, user: User, event: Event) -> bool:
    """Send `event` to `user` once. False means it had already been sent."""
    channels = _channels_for(user, event)
    if not channels:
        return False
    try:  # saving a bell item writes the mark too, so that is inside as well
        db.add(AlertLog(user_id=user.id, key=event.key, day=event.day))
        for channel in channels:
            channel.stage(db, user, event)
        db.commit()
    except IntegrityError:  # another run got there first
        db.rollback()
        return False
    for channel in channels:
        channel.deliver(user, event)
    return True
