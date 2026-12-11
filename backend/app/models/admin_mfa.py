from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class AdminMfa(Base):
    """An admin's authenticator-app (TOTP) setting. Kept apart from users so that
    nothing which rewrites or serialises a user can touch it."""

    __tablename__ = "admin_mfa"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    # The shared secret, encrypted (app/services/mfa.py). Never stored in plain text.
    secret_encrypted: Mapped[str] = mapped_column(String(255), nullable=False)
    # False while the admin has scanned the code but not yet proved it works.
    enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    # The last 30-second step accepted, so one code cannot be used twice.
    last_step: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    failed_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_now
    )


class AdminRecoveryCode(Base):
    """One single-use recovery code, stored as an Argon2 hash."""

    __tablename__ = "admin_recovery_codes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    code_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
