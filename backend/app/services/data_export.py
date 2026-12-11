"""Everything SmartAgri keeps about one user, as a plain dictionary ("Download my data").

Each table lists the columns that may leave the system. A column that is not
listed is never exported, so a new column holding something private stays out
until someone decides otherwise. Other people appear by display name only: no
email address, phone number or account id.

Never exported: password hash, tokens, verification and reset codes, the
authenticator secret and recovery codes, the raw payment-gateway payload.
"""

from datetime import date, datetime, timezone
from decimal import Decimal
from enum import Enum
from typing import Any
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.activity import Feedback, UserActivity
from app.models.crop import Crop
from app.models.cultivation import CultivationSession
from app.models.farm import Farm
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceNegotiationMessage,
    MarketplaceOrder,
)
from app.models.notification import Notification
from app.models.payment import Payment
from app.models.rating import Rating
from app.models.user import User

PROFILE = [
    "id",
    "full_name",
    "email",
    "role",
    "roles",
    "is_verified",
    "phone_number",
    "language",
    "email_alerts",
    "created_at",
]
FARM = [
    "id", "farm_name", "location", "district", "farm_size", "size_unit", "soil_type",
    "irrigation_type", "cultivated_crops", "season", "created_at", "updated_at",
]  # fmt: skip
CROP = [
    "id", "farm_id", "crop_name", "crop_type", "category", "growth_stage", "planting_date",
    "expected_harvest_date", "status", "season", "created_at", "updated_at",
]  # fmt: skip
SESSION = ["id", "crop", "farm_id", "planting_date", "district", "status", "created_at"]
TASK = [
    "id", "type", "title", "description", "why", "day", "scheduled_date", "stage_name", "status",
]  # fmt: skip
LISTING = [
    "id", "crop_name", "crop_type", "quantity", "unit", "price_per_unit", "description",
    "location", "listing_type", "status", "created_at", "updated_at",
]  # fmt: skip
ORDER = [
    "id", "listing_id", "requested_quantity", "proposed_price", "agreed_price", "buyer_note",
    "seller_note", "counter_offer_price", "status", "payment_status", "created_at", "updated_at",
    "accepted_at", "delivered_at", "completed_at", "paid_at",
]  # fmt: skip
MESSAGE = ["message", "proposed_price", "created_at"]
PAYMENT = ["id", "order_id", "amount", "currency", "status", "created_at", "updated_at"]
RATING = ["order_id", "score", "comment", "created_at"]
NOTIFICATION = ["type", "title", "body", "is_read", "created_at"]
ACTIVITY = ["action", "entity_type", "details", "created_at"]
FEEDBACK = ["type", "subject", "message", "status", "admin_reply", "created_at", "resolved_at"]


def _plain(value: Any) -> Any:
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return float(value)
    return value


def _row(obj: Any, columns: list[str]) -> dict[str, Any]:
    return {name: _plain(getattr(obj, name)) for name in columns}


def _photo(value: str | None) -> str | None:
    """Only a stored file path is worth listing; an inline image would bloat the file."""
    return value if value and value.startswith("/uploads/") else None


def _names(db: Session, ids: set[int]) -> dict[int, str]:
    if not ids:
        return {}
    rows = db.execute(select(User.id, User.full_name).where(User.id.in_(ids))).all()
    return {uid: name for uid, name in rows}


def build_export(db: Session, user: User) -> dict[str, Any]:
    uid = user.id

    profile = _row(user, PROFILE)
    profile["profile_image"] = _photo(user.profile_image)

    farms = db.execute(select(Farm).where(Farm.owner_id == uid)).scalars().all()
    crops = db.execute(select(Crop).where(Crop.owner_id == uid)).scalars().all()
    sessions = (
        db.execute(select(CultivationSession).where(CultivationSession.user_id == str(uid)))
        .unique()
        .scalars()
        .all()
    )
    listings = (
        db.execute(select(MarketplaceListing).where(MarketplaceListing.owner_id == uid))
        .scalars()
        .all()
    )
    orders = (
        db.execute(
            select(MarketplaceOrder).where(
                or_(MarketplaceOrder.buyer_id == uid, MarketplaceOrder.seller_id == uid)
            )
        )
        .scalars()
        .all()
    )
    order_ids = [o.id for o in orders]
    messages = (
        db.execute(
            select(MarketplaceNegotiationMessage)
            .where(MarketplaceNegotiationMessage.order_id.in_(order_ids))
            .order_by(MarketplaceNegotiationMessage.created_at)
        )
        .scalars()
        .all()
        if order_ids
        else []
    )
    payments = (
        db.execute(select(Payment).where(Payment.order_id.in_(order_ids))).scalars().all()
        if order_ids
        else []
    )
    ratings = (
        db.execute(select(Rating).where(or_(Rating.rater_id == uid, Rating.ratee_id == uid)))
        .scalars()
        .all()
    )

    people = {o.buyer_id for o in orders} | {o.seller_id for o in orders}
    people |= {r.rater_id for r in ratings} | {r.ratee_id for r in ratings}
    names = _names(db, people - {uid})

    def other(person_id: int) -> str | None:
        return None if person_id == uid else names.get(person_id)

    order_dicts = []
    for o in orders:
        d = _row(o, ORDER)
        d["your_role"] = "buyer" if o.buyer_id == uid else "seller"
        d["other_party"] = other(o.seller_id if o.buyer_id == uid else o.buyer_id)
        d["messages"] = [
            {**_row(m, MESSAGE), "from": "you" if m.sender_id == uid else "other party"}
            for m in messages
            if m.order_id == o.id
        ]
        d["payments"] = [_row(p, PAYMENT) for p in payments if p.order_id == o.id]
        order_dicts.append(d)

    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "about": (
            "Everything SmartAgri stores about your account. Other people appear by "
            "name only. Passwords, sign-in tokens and security codes are never included."
        ),
        "profile": profile,
        "farms": [{**_row(f, FARM), "photo": _photo(f.image_data)} for f in farms],
        "crops": [_row(c, CROP) for c in crops],
        "cultivations": [
            {
                **_row(s, SESSION),
                "tasks": [_row(t, TASK) | {"photo": _photo(t.photo)} for t in s.tasks],
            }
            for s in sessions
        ],
        "listings": [{**_row(li, LISTING), "photo": _photo(li.image)} for li in listings],
        "orders": order_dicts,
        "ratings": [
            {
                **_row(r, RATING),
                "direction": "given" if r.rater_id == uid else "received",
                "other_party": other(r.ratee_id if r.rater_id == uid else r.rater_id),
            }
            for r in ratings
        ],
        "notifications": [
            _row(n, NOTIFICATION)
            for n in db.execute(select(Notification).where(Notification.user_id == uid))
            .scalars()
            .all()
        ],
        "activity": [
            _row(a, ACTIVITY)
            for a in db.execute(select(UserActivity).where(UserActivity.user_id == uid))
            .scalars()
            .all()
        ],
        "feedback": [
            _row(f, FEEDBACK)
            for f in db.execute(select(Feedback).where(Feedback.user_id == uid)).scalars().all()
        ],
    }
