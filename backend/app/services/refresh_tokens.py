"""Rotating refresh tokens kept in an httpOnly cookie.

A sign-in starts a family. Each refresh marks the presented token used and
issues the next one in the same family. A used token presented again within
REUSE_GRACE_SECONDS is two tabs refreshing together and is answered normally;
after that it means a copy of the token exists somewhere else, so the family is
deleted and the user's token_version is raised, which signs out every device.
"""

import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.security import (
    REFRESH_TOKEN_EXPIRE_DAYS,
    create_refresh_token,
    decode_token,
    token_claims,
    token_is_current,
)
from app.models.refresh_token import RefreshToken
from app.models.user import User

COOKIE_NAME = "smartagri_rt"
COOKIE_PATH = "/auth"
REUSE_GRACE_SECONDS = int(os.getenv("REFRESH_REUSE_GRACE_SECONDS", "10"))


class RefreshError(Exception):
    """The refresh token cannot be used; the caller answers 401 and clears the cookie."""


def _utc(value: datetime) -> datetime:
    """SQLite (tests) drops the timezone; PostgreSQL keeps it."""
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


def _cookie_secure() -> bool:
    return os.getenv("SMARTAGRI_COOKIE_SECURE", "true").lower() != "false"


def set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=COOKIE_PATH,
        httponly=True,
        secure=_cookie_secure(),
        samesite="lax",
    )


def clear_cookie(response: Response) -> None:
    response.delete_cookie(
        COOKIE_NAME, path=COOKIE_PATH, httponly=True, secure=_cookie_secure(), samesite="lax"
    )


def _issue(db: Session, user: User, family: str) -> str:
    jti = secrets.token_urlsafe(24)
    expires = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    db.add(RefreshToken(jti=jti, user_id=user.id, family=family, expires_at=expires))
    return create_refresh_token(token_claims(user), jti, family, expires)


def start_session(db: Session, user: User) -> str:
    """A new family for a sign-in. Also clears out rows that expired. Caller commits."""
    db.execute(delete(RefreshToken).where(RefreshToken.expires_at < datetime.now(timezone.utc)))
    return _issue(db, user, secrets.token_urlsafe(16))


def restart_session(db: Session, user: User) -> str:
    """After a password change: every family of this user ends, this device gets a new one."""
    revoke_user(db, user.id)
    return start_session(db, user)


def revoke_user(db: Session, user_id: int) -> None:
    db.execute(delete(RefreshToken).where(RefreshToken.user_id == user_id))


def revoke_family_of(db: Session, raw: str | None) -> None:
    """Sign-out. A token that does not decode is ignored: there is nothing to end."""
    try:
        family = decode_token(raw or "").get("fam")
    except jwt.InvalidTokenError:
        return
    if family:
        db.execute(delete(RefreshToken).where(RefreshToken.family == family))
        db.commit()


def rotate(db: Session, raw: str | None) -> tuple[User, str]:
    """Check the presented token and return its user with the next token.

    Commits before raising when it has ended a family, so that survives the 401.
    """
    try:
        data = decode_token(raw or "")
        jti = data["jti"]
    except (jwt.InvalidTokenError, KeyError):
        raise RefreshError from None
    if data.get("type") != "refresh":
        raise RefreshError

    row = db.execute(select(RefreshToken).where(RefreshToken.jti == jti)).scalar_one_or_none()
    user = db.get(User, row.user_id) if row else None
    if row is None or user is None or user.is_suspended or not token_is_current(data, user):
        raise RefreshError

    now = datetime.now(timezone.utc)
    if _utc(row.expires_at) < now:
        raise RefreshError
    if row.used_at is not None and (now - _utc(row.used_at)).total_seconds() > REUSE_GRACE_SECONDS:
        db.execute(delete(RefreshToken).where(RefreshToken.family == row.family))
        user.token_version += 1
        db.commit()
        raise RefreshError
    if row.used_at is None:
        row.used_at = now
    token = _issue(db, user, row.family)
    db.commit()
    return user, token
