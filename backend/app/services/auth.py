import os
import secrets

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.security import hash_password, needs_rehash, verify_password
from app.models.user import User, UserRole
from app.schemas.auth import UserRegister

ALLOWED_REGISTRATION_ROLES = {UserRole.TRADER, UserRole.LAND_OWNER}

ROLE_REDIRECT_PATHS = {
    UserRole.ADMIN: "/admin/dashboard",
    UserRole.LAND_OWNER: "/landowner/dashboard",
    UserRole.TRADER: "/trader/dashboard",
    UserRole.VISITOR: "/marketplace",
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


def create_user(db: Session, user_in: UserRegister) -> User:
    import os
    from datetime import datetime, timedelta, timezone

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
        email_verification_token=code,
        email_code_expires=expires,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def generate_verification_token(db: Session, user: User) -> str:
    from datetime import datetime, timedelta, timezone

    code = _otp_code()
    user.email_verification_token = code
    user.email_code_expires = datetime.now(timezone.utc) + timedelta(minutes=10)
    db.commit()
    return code


def generate_reset_token(db: Session, user: User) -> str:
    from datetime import datetime, timedelta, timezone

    token = secrets.token_urlsafe(32)
    user.reset_token = token
    user.reset_token_expires = datetime.now(timezone.utc) + timedelta(hours=1)
    db.commit()
    return token


def authenticate_user(db: Session, email: str, password: str) -> User | None:
    user = get_user_by_email(db, email)
    if user is None:
        return None
    if not verify_password(password, user.hashed_password):
        return None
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


def get_redirect_path(user: User) -> str:
    if user.must_change_password:
        return "/change-password"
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
    from datetime import datetime, timedelta, timezone

    code = _otp_code()
    user.pending_email = new_email
    user.email_verification_token = code
    user.email_code_expires = datetime.now(timezone.utc) + timedelta(minutes=10)
    return code


def cancel_email_change(user: User) -> None:
    # The code columns also hold a new account's registration code: leave that alone.
    if user.pending_email is None:
        return
    user.pending_email = None
    user.email_verification_token = None
    user.email_code_expires = None


def apply_email_change(user: User, new_email: str) -> None:
    user.email = new_email
    cancel_email_change(user)
    # A reset link sent to the old address must stop working.
    user.reset_token = None
    user.reset_token_expires = None
