import os
import secrets
from datetime import datetime, timedelta, timezone

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.security import (
    hash_password,
    hash_secret,
    needs_rehash,
    secret_matches,
    verify_password,
)
from app.models.user import User, UserRole
from app.schemas.auth import UserRegister

ALLOWED_REGISTRATION_ROLES = {UserRole.TRADER, UserRole.LAND_OWNER}

# A 6-digit code is dropped after this many wrong guesses; a new one can be asked for.
MAX_CODE_ATTEMPTS = 5
# This many wrong passwords in a row lock the account for a short time. The lock is
# short on purpose: anyone who knows an address can trigger it.
MAX_LOGIN_FAILURES = 10
LOGIN_LOCK = timedelta(minutes=15)

ROLE_REDIRECT_PATHS = {
    UserRole.ADMIN: "/admin/dashboard",
    UserRole.LAND_OWNER: "/landowner/dashboard",
    UserRole.TRADER: "/trader/dashboard",
}


def normalize_email(email: str) -> str:
    """E-mails are stored and compared in lower case, so "Name@x.com" and
    "name@x.com" are one account rather than a failed login or a duplicate."""
    return str(email).strip().lower()


def get_user_by_email(db: Session, email: str) -> User | None:
    return (
        db.execute(select(User).where(func.lower(User.email) == normalize_email(email)))
        .scalars()
        .first()
    )


def _otp_code() -> str:
    return f"{secrets.randbelow(1000000):06d}"


def create_user(db: Session, user_in: UserRegister) -> tuple[User, str | None]:
    """Returns the new user and the plain code to mail (None when e-mail is off).
    Only the hash of the code is stored."""
    valid_roles = [r for r in user_in.roles if r in ALLOWED_REGISTRATION_ROLES]
    if not valid_roles:
        raise ValueError("Only Trader and Land Owner accounts can register")

    primary_role = valid_roles[0]
    email_enabled = os.getenv("EMAIL_ENABLED", "true").lower() == "true"
    code = _otp_code() if email_enabled else None
    expires = datetime.now(timezone.utc) + timedelta(minutes=10) if email_enabled else None
    user = User(
        full_name=user_in.full_name,
        email=normalize_email(user_in.email),
        hashed_password=hash_password(user_in.password),
        role=primary_role,
        roles=[r.value for r in valid_roles],
        is_verified=not email_enabled,
        language=user_in.language,
        email_verification_token=hash_secret(code) if code else None,
        email_code_expires=expires,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user, code


def generate_verification_token(db: Session, user: User) -> str:
    code = _otp_code()
    user.email_verification_token = hash_secret(code)
    user.email_code_expires = datetime.now(timezone.utc) + timedelta(minutes=10)
    user.code_failed_attempts = 0
    db.commit()
    return code


def generate_reset_token(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    user.reset_token = hash_secret(token)
    user.reset_token_expires = datetime.now(timezone.utc) + timedelta(hours=1)
    db.commit()
    return token


def _as_utc(value: datetime) -> datetime:
    """SQLite (tests) drops the timezone; PostgreSQL keeps it."""
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


def _count_login_failure(db: Session, user: User) -> None:
    """Count one wrong password; at the limit lock the account and start the count over.
    The count is a single SQL update, so parallel guesses cannot slip past it."""
    failures = db.execute(
        update(User)
        .where(User.id == user.id)
        .values(login_failed_attempts=User.login_failed_attempts + 1)
        .returning(User.login_failed_attempts)
    ).scalar_one()
    if failures >= MAX_LOGIN_FAILURES:
        db.execute(
            update(User)
            .where(User.id == user.id)
            .values(
                login_failed_attempts=0,
                login_locked_until=datetime.now(timezone.utc) + LOGIN_LOCK,
            )
        )
    db.commit()


def authenticate_user(db: Session, email: str, password: str) -> User | None:
    """The user, or None for an unknown address, a wrong password or a locked account:
    the caller shows the same message for all three."""
    user = get_user_by_email(db, email)
    if user is None:
        return None
    # Always check the password, so a locked account does not answer faster.
    password_ok = verify_password(password, user.hashed_password)
    locked = user.login_locked_until is not None and _as_utc(
        user.login_locked_until
    ) > datetime.now(timezone.utc)
    if locked:
        return None
    if not password_ok:
        _count_login_failure(db, user)
        return None
    if user.login_failed_attempts or user.login_locked_until is not None:
        user.login_failed_attempts = 0
        user.login_locked_until = None
        db.commit()
    if needs_rehash(user.hashed_password):
        # Only if the stored hash is still the one just checked: a password
        # change that landed in between must not be overwritten.
        db.execute(
            update(User)
            .where(User.id == user.id, User.hashed_password == user.hashed_password)
            .values(hashed_password=hash_password(password))
        )
        db.commit()
    return user


def check_code(db: Session, user: User, supplied: str) -> bool:
    """True if `supplied` is the live e-mail code. Every try is counted (committed even
    though the caller then raises); after MAX_CODE_ATTEMPTS the code is dropped, so a
    6-digit code cannot be guessed whatever the IP address. A right code is not cleared
    here: the caller does that with the change it unlocks."""
    expires = user.email_code_expires
    if (
        not user.email_verification_token
        or expires is None
        or datetime.now(timezone.utc) > _as_utc(expires)
    ):
        return False
    # One SQL update, so a burst of parallel guesses is still counted one by one.
    tries = db.execute(
        update(User)
        .where(User.id == user.id)
        .values(code_failed_attempts=User.code_failed_attempts + 1)
        .returning(User.code_failed_attempts)
    ).scalar_one()
    if tries <= MAX_CODE_ATTEMPTS and secret_matches(user.email_verification_token, supplied):
        db.refresh(user)  # the count was changed in SQL; the caller resets it
        return True
    if tries >= MAX_CODE_ATTEMPTS:
        db.execute(
            update(User)
            .where(User.id == user.id)
            .values(email_verification_token=None, email_code_expires=None)
        )
    db.commit()
    return False


def get_redirect_path(user: User) -> str:
    if user.role == UserRole.ADMIN:
        return "/admin/dashboard"
    user_roles = user.roles or [user.role.value]
    if len(user_roles) > 1:
        return "/role-select"
    return ROLE_REDIRECT_PATHS.get(user.role, "/marketplace")


def ensure_admin_user(db: Session) -> User:
    # The admin e-mail and password live only in the environment (.env),
    # never in the code.
    admin_email = os.getenv("ADMIN_EMAIL")
    admin_password = os.getenv("ADMIN_PASSWORD")
    admin_full_name = os.getenv("ADMIN_FULL_NAME", "System Administrator")
    if not admin_email:
        raise RuntimeError(
            "ADMIN_EMAIL is not set, so the admin account was not checked or "
            "created. Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env."
        )

    # The address must be one the API can read back: one the schema refuses (a reserved
    # .test domain, a typo) would otherwise be saved and then break every user list.
    try:
        TypeAdapter(EmailStr).validate_python(admin_email)
    except ValidationError:
        raise RuntimeError(
            "ADMIN_EMAIL is not a valid e-mail address, so the admin account was not "
            "checked or created. Fix it in backend/.env and restart."
        ) from None

    user = get_user_by_email(db, admin_email)
    if user is not None:
        return user

    if not admin_password:
        raise RuntimeError(
            "ADMIN_PASSWORD is not set, so the admin account was not created. "
            "Set it in backend/.env and restart."
        )

    user = User(
        full_name=admin_full_name,
        email=admin_email,
        hashed_password=hash_password(admin_password),
        role=UserRole.ADMIN,
        roles=[UserRole.ADMIN.value],
        is_verified=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def start_email_change(user: User, new_email: str) -> str:
    """Hold the new address until the code sent to it is entered. The caller commits."""
    code = _otp_code()
    user.pending_email = new_email
    user.email_verification_token = hash_secret(code)
    user.code_failed_attempts = 0
    user.email_code_expires = datetime.now(timezone.utc) + timedelta(minutes=10)
    return code


def cancel_email_change(user: User) -> None:
    # The code columns also hold a new account's registration code: leave that alone.
    if user.pending_email is None:
        return
    user.pending_email = None
    user.email_verification_token = None
    user.email_code_expires = None
    user.code_failed_attempts = 0


def apply_email_change(user: User, new_email: str) -> None:
    user.email = new_email
    cancel_email_change(user)
    # A reset link sent to the old address must stop working.
    user.reset_token = None
    user.reset_token_expires = None
