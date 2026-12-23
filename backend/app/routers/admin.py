import csv
import io
import logging
from datetime import datetime, timedelta, timezone
from functools import partial
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import String, cast, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import get_db, require_admin
from app.models.activity import Feedback, UserActivity
from app.models.cultivation import CultivationSession
from app.models.farm import Farm
from app.models.marketplace import MarketplaceListing, MarketplaceListingStatus, MarketplaceOrder
from app.models.user import User, UserRole
from app.schemas.jobs import JobsRead
from app.schemas.user import UserRead
from app.services import account_deletion, jobs
from app.services.auth import (
    generate_verification_token,
)
from app.services.email import send_feedback_reply_email, send_verification_email
from app.services.email_queue import queue_email
from app.services.marketplace_service import cancel_pending_orders_of
from app.services.notification_service import create_notification

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin", tags=["admin"])

# Upper bound on rows a list endpoint returns in one call; page with ?offset=.
MAX_PAGE = 500


# ── Pydantic schemas (admin-local) ────────────────────────────────────────────


class AdminUserPatch(BaseModel):
    # An admin may suspend or unsuspend an account, nothing else: name, e-mail and
    # roles belong to the person, so any other field is refused.
    model_config = ConfigDict(extra="forbid")
    is_suspended: Optional[bool] = None


class FeedbackReply(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    reply: str = Field(min_length=1, max_length=5000)


class ActivityRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: Optional[int] = None
    actor_id: Optional[int] = None
    action: str
    entity_type: Optional[str] = None
    details: Optional[str] = None
    created_at: datetime
    user_name: Optional[str] = None
    actor_name: Optional[str] = None


class FeedbackRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: Optional[int] = None
    type: str
    subject: str
    message: str
    status: str
    admin_reply: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None
    # Who sent it; empty when the account has since been deleted.
    user_name: Optional[str] = None
    user_email: Optional[str] = None


# ── Helpers ───────────────────────────────────────────────────────────────────


def _names_by_id(db: Session, ids) -> dict[int, str]:
    """Full names for a set of user ids, in one query."""
    ids = {i for i in ids if i is not None}
    if not ids:
        return {}
    return dict(db.execute(select(User.id, User.full_name).where(User.id.in_(ids))).all())


def log_activity(
    db: Session,
    *,
    user_id: int | None,
    actor_id: int | None,
    action: str,
    entity_type: str | None = None,
    details: str | None = None,
) -> None:
    entry = UserActivity(
        user_id=user_id,
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        details=details,
        created_at=datetime.now(timezone.utc),
    )
    db.add(entry)
    db.commit()


# ── User management ───────────────────────────────────────────────────────────


@router.get("/users")
def list_users(
    search: Optional[str] = None,
    role: Optional[str] = None,
    suspended: Optional[bool] = None,
    limit: int = Query(MAX_PAGE, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    # Validate role before building query so we fail fast with a clean error
    role_val = None
    if role:
        try:
            role_val = UserRole(role).value
        except ValueError:
            raise HTTPException(status_code=422, detail=f"Invalid role: {role}") from None

    q = select(User).where(User.deleted_at.is_(None))
    if search:
        like = f"%{search}%"
        q = q.where((User.full_name.ilike(like)) | (User.email.ilike(like)))
    if suspended is not None:
        q = q.where(User.is_suspended == suspended)
    # The primary role column AND the roles list, so a dual-role account shows up
    # whichever of its roles is the primary one. roles is a JSON array of plain
    # role names, so a quoted match on its text form finds exactly one name.
    if role_val:
        q = q.where(
            (User.role == UserRole(role_val)) | cast(User.roles, String).like(f'%"{role_val}"%')
        )
    q = q.order_by(User.created_at.desc(), User.id.desc()).offset(offset).limit(limit)

    rows = []
    for u in db.execute(q).scalars():
        # One row that no longer fits the schema must not take the whole list down.
        try:
            d = UserRead.model_validate(u).model_dump(mode="json")
        except ValidationError:
            logger.warning("Admin user list skipped user %s: its data does not validate", u.id)
            continue
        d["is_verified"] = bool(u.is_verified)  # force-include
        rows.append(d)
    return JSONResponse(rows)


@router.patch("/users/{user_id}", response_model=UserRead)
def admin_patch_user(
    user_id: int,
    payload: AdminUserPatch,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> UserRead:
    user = db.get(User, user_id)
    if not user or user.deleted_at:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id and payload.is_suspended:
        raise HTTPException(status_code=400, detail="Cannot suspend yourself")
    # Other admins may not touch the main admin at all: a changed e-mail would
    # let them reset its password.
    if user.is_main_admin and user.id != admin.id:
        raise HTTPException(
            status_code=403, detail="The main admin account cannot be changed by another admin"
        )

    changes = []
    if payload.is_suspended is not None:
        user.is_suspended = payload.is_suspended
        changes.append("suspended" if payload.is_suspended else "unsuspended")

    db.commit()
    # After the commit, so an order placed from now on already sees the suspension.
    if payload.is_suspended:
        cancel_pending_orders_of(db, user.id, partial(queue_email, background_tasks))
    db.refresh(user)
    log_activity(
        db,
        user_id=user.id,
        actor_id=admin.id,
        action="admin_edit_user",
        entity_type="user",
        details=f"{user.email}: {', '.join(changes) or 'no changes'}",
    )
    return UserRead.model_validate(user)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> None:
    user = db.get(User, user_id)
    if not user or user.deleted_at:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot delete yourself")
    if user.is_main_admin:
        raise HTTPException(status_code=403, detail="The main admin account cannot be deleted")
    refused = "This user has an open order. Orders must be completed or cancelled first."
    if account_deletion.open_order_count(db, user.id):
        raise HTTPException(status_code=409, detail=refused)
    log_activity(
        db,
        user_id=None,
        actor_id=admin.id,
        action="admin_delete_user",
        entity_type="user",
        details=f"Deleted {user.email}",
    )
    try:
        account_deletion.delete_and_clean(db, user_id)
    except account_deletion.OpenOrdersError as exc:
        raise HTTPException(status_code=409, detail=refused) from exc


# ── Marketplace oversight ─────────────────────────────────────────────────────


@router.get("/marketplace/listings")
def admin_list_listings(
    limit: int = Query(MAX_PAGE, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    listings = (
        db.execute(
            select(MarketplaceListing)
            .order_by(MarketplaceListing.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        .scalars()
        .all()
    )
    return [
        {
            "id": str(listing.id),
            "crop_name": listing.crop_name,
            "crop_type": listing.crop_type,
            "quantity": listing.quantity,
            "unit": listing.unit,
            "price_per_unit": listing.price_per_unit,
            "status": listing.status.value if hasattr(listing.status, "value") else listing.status,
            "listing_type": listing.listing_type,
            "owner_id": listing.owner_id,
            "owner_name": listing.owner_name,
            "created_at": listing.created_at.isoformat() if listing.created_at else None,
        }
        for listing in listings
    ]


@router.patch("/marketplace/listings/{listing_id}/archive", status_code=200)
def admin_archive_listing(
    listing_id: str,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    try:
        uid = UUID(listing_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid listing ID") from None
    listing = db.get(MarketplaceListing, uid)
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    tell_owner = not listing.archived_by_admin and listing.owner.deleted_at is None
    listing.status = MarketplaceListingStatus.ARCHIVED
    listing.archived_by_admin = True
    if tell_owner:
        create_notification(
            db,
            user_id=listing.owner_id,
            type="listing_removed",
            title=f"Listing Removed — {listing.crop_name}",
            link="/marketplace?tab=listings",
        )
    db.commit()
    log_activity(
        db,
        user_id=listing.owner_id,
        actor_id=admin.id,
        action="admin_archive_listing",
        entity_type="listing",
        details=str(listing_id),
    )
    return {"ok": True}


@router.get("/marketplace/orders")
def admin_list_orders(
    limit: int = Query(MAX_PAGE, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    orders = (
        db.execute(
            select(MarketplaceOrder)
            .order_by(MarketplaceOrder.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        .scalars()
        .all()
    )
    return [
        {
            "id": str(o.id),
            "listing_id": str(o.listing_id),
            "listing_name": o.listing_name,
            "buyer_id": o.buyer_id,
            "buyer_name": o.buyer_name,
            "seller_id": o.seller_id,
            "seller_name": o.seller_name,
            "requested_quantity": o.requested_quantity,
            "unit": o.unit,
            "payment_status": o.payment_status.value,
            "agreed_price": o.agreed_price,
            "proposed_price": o.proposed_price,
            "status": o.status.value if hasattr(o.status, "value") else o.status,
            "created_at": o.created_at.isoformat() if o.created_at else None,
        }
        for o in orders
    ]


# ── Farm oversight ────────────────────────────────────────────────────────────


@router.get("/farms")
def admin_list_farms(
    limit: int = Query(MAX_PAGE, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    farms = (
        db.execute(select(Farm).order_by(Farm.created_at.desc()).limit(limit).offset(offset))
        .scalars()
        .all()
    )
    owners = _names_by_id(db, {f.owner_id for f in farms})
    return [
        {
            "id": str(f.id),
            "name": f.farm_name,
            "district": f.district,
            "size": f.farm_size,
            "size_unit": f.size_unit,
            "owner_id": f.owner_id,
            "owner_name": owners.get(f.owner_id),
            "created_at": f.created_at.isoformat() if f.created_at else None,
        }
        for f in farms
    ]


# ── Activity log ──────────────────────────────────────────────────────────────


@router.get("/activity", response_model=list[ActivityRead])
def admin_list_activity(
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> list[ActivityRead]:
    rows = (
        db.execute(select(UserActivity).order_by(UserActivity.created_at.desc()).limit(limit))
        .scalars()
        .all()
    )
    names = _names_by_id(db, {i for r in rows for i in (r.user_id, r.actor_id)})
    result = []
    for r in rows:
        item = ActivityRead.model_validate(r)
        item.user_name, item.actor_name = names.get(r.user_id), names.get(r.actor_id)
        result.append(item)
    return result


# ── Feedback ──────────────────────────────────────────────────────────────────


@router.get("/feedback", response_model=list[FeedbackRead])
def admin_list_feedback(
    feedback_status: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> list[FeedbackRead]:
    q = select(Feedback).order_by(Feedback.created_at.desc())
    if feedback_status:
        q = q.where(Feedback.status == feedback_status)
    rows = db.execute(q).scalars().all()
    senders = (
        {
            u.id: u
            for u in db.execute(
                select(User).where(User.id.in_({r.user_id for r in rows if r.user_id}))
            ).scalars()
        }
        if rows
        else {}
    )
    result = []
    for r in rows:
        item = FeedbackRead.model_validate(r)
        sender = senders.get(r.user_id)
        if sender is not None:
            item.user_name, item.user_email = sender.full_name, sender.email
        result.append(item)
    return result


@router.delete("/feedback/{feedback_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_feedback(
    feedback_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> None:
    fb = db.get(Feedback, feedback_id)
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback not found")
    db.delete(fb)
    db.commit()


@router.post("/feedback/{feedback_id}/reply", response_model=FeedbackRead)
def admin_reply_feedback(
    feedback_id: int,
    payload: FeedbackReply,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> FeedbackRead:
    fb = db.get(Feedback, feedback_id)
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback not found")
    fb.admin_reply = payload.reply
    fb.status = "resolved"
    fb.resolved_at = datetime.now(timezone.utc)

    user = db.get(User, fb.user_id) if fb.user_id else None
    if user:
        create_notification(
            db,
            user_id=user.id,
            type="feedback_reply",
            title=f"Reply to your feedback — {fb.subject}",
            body=payload.reply,
        )

    db.commit()
    db.refresh(fb)

    if user and user.email:
        queue_email(
            background_tasks,
            send_feedback_reply_email,
            user.email,
            user.full_name,
            fb.subject,
            payload.reply,
            user.language,
        )

    return FeedbackRead.model_validate(fb)


# ── Reports ───────────────────────────────────────────────────────────────────


@router.get("/reports")
def admin_reports(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    all_non_admin = (
        db.execute(select(User).where(User.role != UserRole.ADMIN, User.deleted_at.is_(None)))
        .scalars()
        .all()
    )
    total_users = len(all_non_admin)
    land_owners = sum(
        1
        for u in all_non_admin
        if (u.roles and "Land Owner" in u.roles) or (not u.roles and u.role == UserRole.LAND_OWNER)
    )
    traders = sum(
        1
        for u in all_non_admin
        if (u.roles and "Trader" in u.roles) or (not u.roles and u.role == UserRole.TRADER)
    )
    active_suspended = select(func.count(User.id)).where(
        User.is_suspended.is_(True), User.deleted_at.is_(None)
    )
    suspended = db.execute(active_suspended).scalar() or 0
    total_farms = db.execute(select(func.count(Farm.id))).scalar() or 0
    total_listings = db.execute(select(func.count(MarketplaceListing.id))).scalar() or 0
    total_orders = db.execute(select(func.count(MarketplaceOrder.id))).scalar() or 0
    open_feedback = (
        db.execute(select(func.count(Feedback.id)).where(Feedback.status == "open")).scalar() or 0
    )

    return {
        "users": {
            "total": total_users,
            "land_owners": land_owners,
            "traders": traders,
            "suspended": suspended,
        },
        "farms": {"total": total_farms},
        "marketplace": {
            "total_listings": total_listings,
            "total_orders": total_orders,
        },
        "feedback": {"open": open_feedback},
    }


# ── Scheduled jobs ────────────────────────────────────────────────────────────


@router.get("/jobs", response_model=JobsRead)
def admin_jobs(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return jobs.overview(db)


# ── Resend verification ────────────────────────────────────────────────────────


@router.post("/users/{user_id}/resend-verification")
def admin_resend_verification(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    user = db.get(User, user_id)
    if not user or user.deleted_at:
        raise HTTPException(status_code=404, detail="User not found")
    if user.is_verified:
        raise HTTPException(status_code=400, detail="User is already verified")
    token = generate_verification_token(db, user)
    try:
        send_verification_email(user.email, user.full_name, token, user.language)
    except Exception:
        logger.warning("verification e-mail failed for user id=%s", user.id, exc_info=True)
        raise HTTPException(
            status_code=502,
            detail="The verification e-mail could not be sent. Check the mail settings.",
        ) from None
    log_activity(
        db,
        user_id=user.id,
        actor_id=admin.id,
        action="admin_resend_verification",
        entity_type="user",
        details=user.email,
    )
    return {"message": f"Verification email re-sent to {user.email}"}


# ── CSV Exports ────────────────────────────────────────────────────────────────


def _csv_safe(value):
    """Stop a spreadsheet running user-entered text as a formula.

    Excel and Sheets evaluate a cell that starts with = + - or @, so a farm
    named "=HYPERLINK(...)" would execute when an admin opens the export. A
    leading quote makes the cell plain text.
    """
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def _csv_response(rows: list[dict], columns: tuple[str, ...], filename: str) -> StreamingResponse:
    # The columns are passed in so an export with no rows still has its header.
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=columns)
    writer.writeheader()
    writer.writerows({k: _csv_safe(v) for k, v in row.items()} for row in rows)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


_USERS_COLUMNS = (
    "id",
    "full_name",
    "email",
    "role",
    "roles",
    "is_verified",
    "is_suspended",
    "created_at",
)


@router.get("/export/users.csv")
def export_users_csv(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    users = (
        db.execute(select(User).where(User.deleted_at.is_(None)).order_by(User.created_at.desc()))
        .scalars()
        .all()
    )
    rows = [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "role": u.role.value,
            "roles": ",".join(u.roles or []),
            "is_verified": u.is_verified,
            "is_suspended": u.is_suspended,
            "created_at": u.created_at.isoformat() if u.created_at else "",
        }
        for u in users
    ]
    return _csv_response(rows, _USERS_COLUMNS, "smartagri_users.csv")


_ORDERS_COLUMNS = (
    "id",
    "listing_name",
    "buyer",
    "seller",
    "quantity",
    "agreed_price",
    "status",
    "created_at",
    "completed_at",
)


@router.get("/export/orders.csv")
def export_orders_csv(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    orders = (
        db.execute(select(MarketplaceOrder).order_by(MarketplaceOrder.created_at.desc()))
        .scalars()
        .all()
    )
    rows = [
        {
            "id": str(o.id),
            "listing_name": o.listing_name,
            "buyer": o.buyer_name,
            "seller": o.seller_name,
            "quantity": float(o.requested_quantity),
            "agreed_price": float(o.agreed_price or o.proposed_price or 0) or "",
            "status": o.status.value,
            "created_at": o.created_at.isoformat() if o.created_at else "",
            "completed_at": o.completed_at.isoformat() if o.completed_at else "",
        }
        for o in orders
    ]
    return _csv_response(rows, _ORDERS_COLUMNS, "smartagri_orders.csv")


_ACTIVITY_COLUMNS = (
    "id",
    "user_id",
    "actor_id",
    "action",
    "entity_type",
    "details",
    "created_at",
)


@router.get("/export/activity.csv")
def export_activity_csv(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    activities = (
        db.execute(select(UserActivity).order_by(UserActivity.created_at.desc()).limit(5000))
        .scalars()
        .all()
    )
    rows = [
        {
            "id": a.id,
            "user_id": a.user_id,
            "actor_id": a.actor_id,
            "action": a.action,
            "entity_type": a.entity_type or "",
            "details": a.details or "",
            "created_at": a.created_at.isoformat() if a.created_at else "",
        }
        for a in activities
    ]
    return _csv_response(rows, _ACTIVITY_COLUMNS, "smartagri_activity.csv")


# ── Farm data export (for research) ──────────────────────────────────────────


_FARMS_COLUMNS = (
    "farm_id",
    "farm_name",
    "district",
    "soil_type",
    "irrigation_type",
    "size",
    "size_unit",
    "season",
    "owner_name",
    "owner_email",
    "crop",
    "cultivation_status",
    "planting_date",
)


@router.get("/export/farms.csv")
def export_farms_csv(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    farms = db.execute(select(Farm).order_by(Farm.created_at.desc())).scalars().all()
    rows = []
    for f in farms:
        owner = db.get(User, f.owner_id)
        sessions = (
            db.execute(select(CultivationSession).where(CultivationSession.farm_id == f.id))
            .unique()
            .scalars()
            .all()
        )
        if sessions:
            for s in sessions:
                rows.append(
                    {
                        "farm_id": str(f.id),
                        "farm_name": f.farm_name,
                        "district": f.district or "",
                        "soil_type": f.soil_type or "",
                        "irrigation_type": f.irrigation_type or "",
                        "size": f.farm_size,
                        "size_unit": f.size_unit,
                        "season": f.season or "",
                        "owner_name": owner.full_name if owner else "",
                        "owner_email": owner.email if owner else "",
                        "crop": s.crop,
                        "cultivation_status": s.status,
                        "planting_date": s.planting_date.isoformat(),
                    }
                )
        else:
            rows.append(
                {
                    "farm_id": str(f.id),
                    "farm_name": f.farm_name,
                    "district": f.district or "",
                    "soil_type": f.soil_type or "",
                    "irrigation_type": f.irrigation_type or "",
                    "size": f.farm_size,
                    "size_unit": f.size_unit,
                    "season": f.season or "",
                    "owner_name": owner.full_name if owner else "",
                    "owner_email": owner.email if owner else "",
                    "crop": "",
                    "cultivation_status": "",
                    "planting_date": "",
                }
            )
    return _csv_response(rows, _FARMS_COLUMNS, "smartagri_farms.csv")


# ── Harvest forecast ──────────────────────────────────────────────────────────


@router.get("/harvest-forecast")
def admin_harvest_forecast(
    district: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    # Tasks are already joined onto the session, and farms come in with one extra
    # query; users are looked up in one batch below. The number of queries stays
    # the same however many sessions there are.
    q = (
        select(CultivationSession)
        .where(CultivationSession.status == "active")
        .options(selectinload(CultivationSession.farm))
    )
    if district:
        q = q.where(CultivationSession.district == district)
    sessions = db.execute(q).unique().scalars().all()

    owner_ids = {session.user_id for session in sessions}
    users = (
        {u.id: u for u in db.execute(select(User).where(User.id.in_(owner_ids))).scalars()}
        if owner_ids
        else {}
    )

    results = []
    for session in sessions:
        tasks = session.tasks
        if not tasks:
            continue

        max_day = max((t.day for t in tasks), default=0)
        harvest_str = (session.planting_date + timedelta(days=max_day)).isoformat()

        farm = session.farm
        user = users.get(session.user_id)
        # A session whose owner no longer exists is left-over data, not a harvest to plan for.
        if user is None:
            continue

        results.append(
            {
                "session_id": str(session.id),
                "farm_name": farm.farm_name if farm else "—",
                "district": session.district or (farm.district if farm else "—") or "—",
                "crop": session.crop,
                "farmer_name": user.full_name if user else "—",
                "planting_date": session.planting_date.isoformat(),
                "estimated_harvest_date": harvest_str,
                "farm_size": farm.farm_size if farm else None,
                "size_unit": farm.size_unit if farm else "acres",
            }
        )

    results.sort(key=lambda x: x["estimated_harvest_date"] or "9999-12-31")
    return results


_HARVEST_COLUMNS = (
    "farm_name",
    "district",
    "crop",
    "farmer_name",
    "planting_date",
    "estimated_harvest_date",
    "farm_size",
    "size_unit",
)


@router.get("/export/harvest.csv")
def export_harvest_csv(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    data = admin_harvest_forecast(db=db, _=_)
    rows = [
        {
            "farm_name": r["farm_name"],
            "district": r["district"],
            "crop": r["crop"],
            "farmer_name": r["farmer_name"],
            "planting_date": r["planting_date"],
            "estimated_harvest_date": r["estimated_harvest_date"] or "",
            "farm_size": r["farm_size"] or "",
            "size_unit": r["size_unit"],
        }
        for r in data
    ]
    return _csv_response(rows, _HARVEST_COLUMNS, "smartagri_harvest_forecast.csv")
