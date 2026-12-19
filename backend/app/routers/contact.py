from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.core.limiter import limiter, scaled, user_or_ip
from app.models.activity import Feedback
from app.models.user import User
from app.services.email import send_contact_message_email
from app.services.email_queue import queue_email

router = APIRouter(prefix="/api/contact", tags=["contact"])


class ContactMessage(BaseModel):
    # Trimmed first, so a field of spaces fails the minimum length.
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    subject: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=1, max_length=5000)


@router.post("", status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("5/minute")
def submit_contact_message(
    request: Request, payload: ContactMessage, background_tasks: BackgroundTasks
):
    queue_email(
        background_tasks,
        send_contact_message_email,
        payload.name,
        payload.email,
        payload.subject,
        payload.message,
    )
    return {"status": "sent"}


class FeedbackCreate(BaseModel):
    # Spaces alone are not a subject or a message.
    model_config = ConfigDict(str_strip_whitespace=True)
    type: Literal["feedback", "complaint", "bug"] = "feedback"
    subject: str = Field(min_length=1, max_length=255)
    message: str = Field(min_length=1, max_length=5000)


# Any signed-in user; the admins read these on their Feedback page.
@router.post("/submit-feedback", status_code=status.HTTP_201_CREATED)
@limiter.limit(scaled("10/hour"), key_func=user_or_ip)
def submit_feedback(
    request: Request,
    payload: FeedbackCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fb = Feedback(
        user_id=current_user.id,
        type=payload.type,
        subject=payload.subject,
        message=payload.message,
        status="open",
        created_at=datetime.now(timezone.utc),
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return {"id": fb.id, "status": "submitted"}
