import os
from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Optional

from sqlalchemy import JSON, Boolean, DateTime, Integer, String, Text
from sqlalchemy import Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base

# How long a user can change their mind after asking to delete their account.
DELETION_GRACE_DAYS = 7


class UserRole(str, Enum):
    ADMIN = "Admin"
    LAND_OWNER = "Land Owner"
    TRADER = "Trader"
    VISITOR = "Visitor"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    # A new address that becomes `email` once the code sent to it is entered.
    pending_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        SAEnum(
            UserRole,
            name="user_role",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=UserRole.VISITOR,
    )
    roles: Mapped[list | None] = mapped_column(JSON, nullable=True)
    is_suspended: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    is_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    # Carried in every token as "ver". Bumped when the password changes, which
    # invalidates every token issued before it.
    token_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    # Set on accounts imported with a shared password; until the owner chooses
    # their own, the API refuses everything except reading /auth/me and
    # changing the password.
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    email_verification_token: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    reset_token: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    reset_token_expires: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    email_code_expires: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Wrong guesses at the e-mail code now held; the code is dropped after the limit.
    code_failed_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    # Wrong passwords since the last good sign-in; the account is locked for a
    # short time at the limit.
    login_failed_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    login_locked_until: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    profile_image: Mapped[str | None] = mapped_column(Text, nullable=True)
    phone_number: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    # "en", "si" or "ta": the language e-mails to this user are written in.
    language: Mapped[str] = mapped_column(
        String(2), nullable=False, default="en", server_default="en"
    )

    # Alerts, reminders and weekly summaries. Codes, resets and order updates are
    # always sent.
    email_alerts: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )

    # Set while a deletion is waiting out its grace period.
    deletion_requested_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Set on an emptied account that is only kept so old orders stay readable.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def deletion_scheduled_for(self) -> Optional[datetime]:
        asked = self.deletion_requested_at
        if asked is None:
            return None
        if asked.tzinfo is None:
            asked = asked.replace(tzinfo=timezone.utc)
        return asked + timedelta(days=DELETION_GRACE_DAYS)

    @property
    def is_main_admin(self) -> bool:
        """The account named by ADMIN_EMAIL, which no other admin may remove."""
        main = os.getenv("ADMIN_EMAIL", "").strip().lower()
        return bool(main) and self.email.lower() == main
