from collections.abc import Generator

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.cors import origin_allowed
from app.core.security import ALGORITHM, SECRET_KEY, token_is_current
from app.db.database import SessionLocal
from app.models.user import User, UserRole

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
oauth2_optional = OAuth2PasswordBearer("/auth/login", auto_error=False)  # allow-secret: URL


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


CSRF_HEADER = "X-Requested-With"
CSRF_VALUE = "smartagri"


def require_csrf(request: Request) -> None:
    """For the endpoints that act on the refresh cookie.

    A page on another site can make the browser send the cookie, but it cannot
    add this header without a CORS preflight that our origin list refuses. The
    Origin check is a second lock: when the browser names an origin, it must be one of ours
    (the CORS list, or the address the request was sent to).
    """
    if request.headers.get(CSRF_HEADER) != CSRF_VALUE:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing CSRF header")
    origin = request.headers.get("origin")
    if origin is not None and not origin_allowed(origin, request.headers.get("host")):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Origin not allowed")


def get_authenticated_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        # A refresh token is signed with the same key, so without this check it
        # would pass as a 7-day access token.
        if payload.get("type") != "access":
            raise credentials_exception
        # sub is the user id, not the e-mail: an e-mail can change (and be
        # re-registered by someone else) while a token is still valid.
        user_id = int(payload.get("sub"))
    except (jwt.InvalidTokenError, TypeError, ValueError) as exc:
        raise credentials_exception from exc

    user = db.get(User, user_id)
    if user is None or not token_is_current(payload, user):
        raise credentials_exception
    if user.is_suspended:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account has been suspended",
        )
    return user


def get_optional_user(
    token: str | None = Depends(oauth2_optional),
    db: Session = Depends(get_db),
) -> User | None:
    """The signed-in user, or None for a guest. A bad or expired token is a guest
    too: a public page must not turn into an error because of it."""
    if not token:
        return None
    try:
        return get_authenticated_user(token, db)
    except HTTPException:
        return None


def get_current_user(user: User = Depends(get_authenticated_user)) -> User:
    """The signed-in user, allowed to use the app.

    An imported account still on its shared password is refused here. Only the
    endpoints needed to get past that use get_authenticated_user instead.
    """
    if user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="PASSWORD_CHANGE_REQUIRED",
        )
    return user


def has_role(user: User, role: UserRole) -> bool:
    """True when the account holds the role, as primary role or in its role list."""
    return user.role == role or role.value in (user.roles or [])


def get_current_land_owner(
    current_user: User = Depends(get_current_user),
) -> User:
    user_roles = current_user.roles or [current_user.role.value]
    if UserRole.LAND_OWNER.value not in user_roles and current_user.role != UserRole.LAND_OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Land Owner access required",
        )
    return current_user


def get_current_trader(
    current_user: User = Depends(get_current_user),
) -> User:
    user_roles = current_user.roles or [current_user.role.value]
    if UserRole.TRADER.value not in user_roles and current_user.role != UserRole.TRADER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Trader access required",
        )
    return current_user


def require_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return current_user
