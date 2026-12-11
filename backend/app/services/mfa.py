"""Authenticator-app (TOTP) sign-in for admin accounts.

Enrolment is opt-in per admin: nothing changes for an admin until they scan the
code and prove it works. The shared secret is stored encrypted with a key derived
from SECRET_KEY (ADR 0004), so a database dump alone does not reveal it. Changing
SECRET_KEY therefore makes enrolled secrets unreadable: run
backend/scripts/reset_admin_mfa.py for each enrolled admin, who then enrols again.
"""

import base64
import hashlib
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
import pyotp
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.security import ALGORITHM, SECRET_KEY, hash_password, token_claims, verify_password
from app.models.admin_mfa import AdminMfa, AdminRecoveryCode
from app.models.user import User

ISSUER = "SmartAgri"
STEP_SECONDS = 30
# A code from the step before or after is accepted: phone clocks drift a little.
WINDOW_STEPS = 1
MAX_FAILED = 5
LOCK_MINUTES = 5
PENDING_MINUTES = 5
RECOVERY_CODE_COUNT = 10
PENDING_TYPE = "mfa"


class MfaError(Exception):
    """Wrong or unusable code. The caller turns it into one 401 with one message."""


def _fernet() -> Fernet:
    digest = hashlib.sha256(b"smartagri-admin-mfa-v1|" + SECRET_KEY.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _encrypt(secret: str) -> str:
    return _fernet().encrypt(secret.encode()).decode()


def _decrypt(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise MfaError("The stored authenticator secret cannot be read") from exc


def get(db: Session, user_id: int) -> AdminMfa | None:
    return db.execute(select(AdminMfa).where(AdminMfa.user_id == user_id)).scalars().first()


def is_enabled(db: Session, user_id: int) -> bool:
    row = get(db, user_id)
    return bool(row and row.enabled)


def recovery_codes_left(db: Session, user_id: int) -> int:
    rows = (
        db.execute(
            select(AdminRecoveryCode).where(
                AdminRecoveryCode.user_id == user_id, AdminRecoveryCode.used_at.is_(None)
            )
        )
        .scalars()
        .all()
    )
    return len(rows)


# ── Enrolment ─────────────────────────────────────────────────────────────────


def begin_setup(db: Session, user: User) -> tuple[str, str]:
    """A fresh secret, stored but not yet switched on. Returns (secret, otpauth URI)."""
    secret = pyotp.random_base32()
    row = get(db, user.id)
    if row is None:
        db.add(AdminMfa(user_id=user.id, secret_encrypted=_encrypt(secret)))
    else:
        row.secret_encrypted = _encrypt(secret)
        row.enabled = False
        row.last_step = 0
    db.commit()
    uri = pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name=ISSUER)
    return secret, uri


def _accepted_step(row: AdminMfa, code: str, now: float | None = None) -> int | None:
    """The step the code belongs to, or None. A step at or before the last one used
    is refused, which is what stops a code being used twice."""
    code = code.strip().replace(" ", "")
    if not (code.isdigit() and len(code) == 6):
        return None
    totp = pyotp.TOTP(_decrypt(row.secret_encrypted), interval=STEP_SECONDS)
    current = int((now if now is not None else time.time()) // STEP_SECONDS)
    for step in range(current - WINDOW_STEPS, current + WINDOW_STEPS + 1):
        if step > row.last_step and secrets.compare_digest(totp.at(step * STEP_SECONDS), code):
            return step
    return None


def _check_not_locked(row: AdminMfa) -> None:
    if row.locked_until is not None:
        until = row.locked_until
        if until.tzinfo is None:
            until = until.replace(tzinfo=timezone.utc)
        if until > datetime.now(timezone.utc):
            raise MfaError("Too many wrong codes")


def _fail(db: Session, row: AdminMfa) -> None:
    row.failed_attempts += 1
    if row.failed_attempts >= MAX_FAILED:
        row.locked_until = datetime.now(timezone.utc) + timedelta(minutes=LOCK_MINUTES)
        row.failed_attempts = 0
    db.commit()


def _new_recovery_codes(db: Session, user_id: int) -> list[str]:
    db.execute(delete(AdminRecoveryCode).where(AdminRecoveryCode.user_id == user_id))
    codes = []
    for _ in range(RECOVERY_CODE_COUNT):
        raw = secrets.token_hex(5)  # 10 hex characters, 40 bits
        codes.append(f"{raw[:5]}-{raw[5:]}")
        db.add(AdminRecoveryCode(user_id=user_id, code_hash=hash_password(raw)))
    return codes


def finish_setup(db: Session, user: User, code: str) -> list[str]:
    """Switch TOTP on once the admin shows a working code. Returns the recovery codes,
    which are shown once and stored only as hashes."""
    row = get(db, user.id)
    if row is None or row.enabled:
        raise MfaError("No setup in progress")
    _check_not_locked(row)
    step = _accepted_step(row, code)
    if step is None:
        _fail(db, row)
        raise MfaError("Wrong code")
    row.enabled = True
    row.last_step = step
    row.failed_attempts = 0
    row.locked_until = None
    codes = _new_recovery_codes(db, user.id)
    db.commit()
    return codes


# ── Sign-in ───────────────────────────────────────────────────────────────────


def create_pending_token(user: User) -> str:
    """Proves the password step. Not an access token and not a refresh token: neither
    get_authenticated_user nor the refresh endpoint accepts it."""
    payload = {
        **token_claims(user),
        "type": PENDING_TYPE,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=PENDING_MINUTES),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def user_from_pending_token(db: Session, token: str) -> User:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("type") != PENDING_TYPE:
            raise MfaError("Wrong token")
        user = db.get(User, int(payload["sub"]))
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError) as exc:
        raise MfaError("Invalid or expired sign-in") from exc
    if user is None or payload.get("ver", 0) != user.token_version or user.is_suspended:
        raise MfaError("Invalid or expired sign-in")
    return user


def _use_recovery_code(db: Session, user_id: int, code: str) -> bool:
    raw = code.strip().lower().replace("-", "").replace(" ", "")
    if len(raw) != 10:
        return False
    rows = (
        db.execute(
            select(AdminRecoveryCode).where(
                AdminRecoveryCode.user_id == user_id, AdminRecoveryCode.used_at.is_(None)
            )
        )
        .scalars()
        .all()
    )
    for row in rows:
        if verify_password(raw, row.code_hash):
            row.used_at = datetime.now(timezone.utc)
            return True
    return False


def verify_sign_in(db: Session, user: User, code: str) -> None:
    """Accept a 6-digit code or a recovery code, or raise MfaError. Commits."""
    row = get(db, user.id)
    if row is None or not row.enabled:
        raise MfaError("Authenticator not set up")
    _check_not_locked(row)
    step = _accepted_step(row, code)
    if step is not None:
        row.last_step = step
    elif not _use_recovery_code(db, user.id, code):
        _fail(db, row)
        raise MfaError("Wrong code")
    row.failed_attempts = 0
    row.locked_until = None
    db.commit()


def disable(db: Session, user: User, password: str, code: str) -> None:
    """Switch TOTP off. Needs the password and a current code (or a recovery code)."""
    if not verify_password(password, user.hashed_password):
        raise MfaError("Wrong password")
    verify_sign_in(db, user, code)
    reset(db, user.id)


def reset(db: Session, user_id: int) -> None:
    """Remove TOTP and its recovery codes. Also used by the recovery script. Commits."""
    db.execute(delete(AdminRecoveryCode).where(AdminRecoveryCode.user_id == user_id))
    db.execute(delete(AdminMfa).where(AdminMfa.user_id == user_id))
    db.commit()
