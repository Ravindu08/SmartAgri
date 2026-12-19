from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import (
    get_authenticated_user,
    get_current_user,
    get_db,
    require_csrf,
)
from app.core.limiter import limiter, scaled
from app.core.security import (
    hash_password,
    hash_secret,
    new_access_token,
    secret_matches,
    verify_password,
)
from app.models.user import User, UserRole
from app.schemas.auth import (
    AuthResponse,
    UserLogin,
    UserRegister,
)
from app.schemas.user import (
    EmailAlertsUpdate,
    EmailChangeCode,
    LanguageUpdate,
    PasswordChange,
    UserRead,
    UserUpdate,
)
from app.services import account_deletion, data_export, refresh_tokens
from app.services.auth import (
    apply_email_change,
    authenticate_user,
    cancel_email_change,
    check_code,
    create_user,
    generate_reset_token,
    generate_verification_token,
    get_redirect_path,
    get_user_by_email,
    normalize_email,
    start_email_change,
)
from app.services.email import is_enabled as email_is_enabled
from app.services.email import (
    send_account_deletion_email,
    send_email_change_email,
    send_password_reset_email,
    send_verification_email,
)
from app.services.email_queue import queue_email
from app.utils.image_storage import ImageTooLargeError, InvalidImageError, store_image

# Sri Lanka has no daylight saving, so a fixed offset needs no time-zone data.
SRI_LANKA = timezone(timedelta(hours=5, minutes=30))

router = APIRouter()


def _as_utc(value: datetime) -> datetime:
    """SQLite (tests) drops the timezone; PostgreSQL keeps it."""
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


# ── Registration ─────────────────────────────────────────────────────────────


class RegisterResponse(BaseModel):
    message: str
    email: str


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(scaled("5/minute"))
def register_user(
    request: Request,
    payload: UserRegister,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> RegisterResponse:
    existing_user = get_user_by_email(db, payload.email)
    if existing_user is not None:
        # Allow adding a new role to an existing verified account
        if not verify_password(payload.password, existing_user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email is already registered",
            )
        if not existing_user.is_verified:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email is already registered but not yet verified. Please check your inbox.",
            )
        current_roles = set(existing_user.roles or [existing_user.role.value])
        new_roles = [
            r
            for r in payload.roles
            if r not in current_roles and r in {UserRole.LAND_OWNER, UserRole.TRADER}
        ]
        if not new_roles:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email is already registered with these roles",
            )
        existing_user.roles = sorted(current_roles | {r.value for r in new_roles})
        db.commit()
        db.refresh(existing_user)
        return RegisterResponse(
            message="Role added successfully. Please log in again.",
            email=existing_user.email,
        )

    valid_roles = [r for r in payload.roles if r in {UserRole.LAND_OWNER, UserRole.TRADER}]
    if not valid_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Trader and Land Owner users can register",
        )

    user, code = create_user(db, payload)
    if code:
        # Sent after the response: the account is already committed, so a slow
        # or failing SMTP server must not turn the registration into an error.
        queue_email(
            background_tasks,
            send_verification_email,
            user.email,
            user.full_name,
            code,
            user.language,
        )
        return RegisterResponse(
            message="Account created. Please check your email to verify your account.",
            email=user.email,
        )
    # EMAIL_ENABLED=false — user is auto-verified, can log in immediately
    return RegisterResponse(
        message="Account created. You can now log in.",
        email=user.email,
    )


# ── Email verification ────────────────────────────────────────────────────────


@router.post("/resend-verification")
@limiter.limit("5/minute")
def resend_verification(
    request: Request,
    email: EmailStr,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    user = get_user_by_email(db, email)
    if user is None or user.is_verified:
        return {"message": "If that email is registered and unverified, a new code has been sent."}
    code = generate_verification_token(db, user)
    queue_email(
        background_tasks,
        send_verification_email,
        user.email,
        user.full_name,
        code,
        user.language,
    )
    return {"message": "If that email is registered and unverified, a new code has been sent."}


class VerifyEmailRequest(BaseModel):
    email: EmailStr
    code: str


# The code is only 6 digits, so guesses have to be rate-limited.
@router.post("/verify-email")
@limiter.limit("10/minute")
def verify_email(request: Request, payload: VerifyEmailRequest, db: Session = Depends(get_db)):
    user = get_user_by_email(db, payload.email)
    if user is None or user.is_verified or not check_code(db, user, payload.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )
    user.is_verified = True
    user.email_verification_token = None
    user.email_code_expires = None
    user.code_failed_attempts = 0
    db.commit()
    return {"message": "Email verified successfully. You can now log in."}


# ── Login ─────────────────────────────────────────────────────────────────────


def _finish_login(db: Session, response: Response, user: User) -> AuthResponse:
    refresh_tokens.set_cookie(response, refresh_tokens.start_session(db, user))
    db.commit()
    return AuthResponse(
        access_token=new_access_token(user),
        token_type="bearer",
        redirect_to=get_redirect_path(user),
        user=UserRead.model_validate(user),
    )


@router.post("/login", response_model=AuthResponse)
@limiter.limit(scaled("10/minute"))
def login_user(
    request: Request, response: Response, payload: UserLogin, db: Session = Depends(get_db)
) -> AuthResponse:
    account_deletion.purge_if_no_worker(db)
    user = authenticate_user(db, payload.email, payload.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="EMAIL_NOT_VERIFIED",
        )

    if user.is_suspended:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been suspended. Please contact support.",
        )

    return _finish_login(db, response, user)


# ── Token refresh ────────────────────────────────────────────────────────────


class RefreshResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


@router.post("/refresh", response_model=RefreshResponse, dependencies=[Depends(require_csrf)])
def refresh_token(request: Request, response: Response, db: Session = Depends(get_db)):
    try:
        user, token = refresh_tokens.rotate(db, request.cookies.get(refresh_tokens.COOKIE_NAME))
    except refresh_tokens.RefreshError:
        refused = JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Invalid or expired refresh token"},
        )
        refresh_tokens.clear_cookie(refused)
        return refused
    refresh_tokens.set_cookie(response, token)
    return RefreshResponse(access_token=new_access_token(user))


@router.post(
    "/logout", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_csrf)]
)
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> None:
    """Ends this sign-in on the server. Works even when the access token has expired."""
    refresh_tokens.revoke_family_of(db, request.cookies.get(refresh_tokens.COOKIE_NAME))
    refresh_tokens.clear_cookie(response)


# ── Forgot / reset password ───────────────────────────────────────────────────


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


@router.post("/forgot-password")
@limiter.limit("5/minute")
def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    user = get_user_by_email(db, payload.email)
    if user is not None and user.is_verified:
        token = generate_reset_token(db, user)
        queue_email(
            background_tasks,
            send_password_reset_email,
            user.email,
            user.full_name,
            token,
            user.language,
        )
    # Always return the same message to prevent email enumeration
    return {"message": "If that email belongs to a verified account, a reset link has been sent."}


@router.post("/reset-password")
@limiter.limit("10/minute")
def reset_password(request: Request, payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    if len(payload.new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Password must be at least 8 characters.",
        )

    # The token is 256 random bits, so looking it up by its hash leaks nothing; the
    # constant-time check on the row found is kept all the same.
    user = db.execute(
        select(User).where(User.reset_token == hash_secret(payload.token))
    ).scalar_one_or_none()

    if (
        user is None
        or user.reset_token_expires is None
        or not secret_matches(user.reset_token, payload.token)
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset link.",
        )

    if datetime.now(timezone.utc) > _as_utc(user.reset_token_expires):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This reset link has expired. Please request a new one.",
        )

    # A reset must not keep the shared password an import gave the account.
    if user.must_change_password and verify_password(payload.new_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The new password must be different from the current one",
        )

    user.hashed_password = hash_password(payload.new_password)
    user.must_change_password = False
    user.token_version += 1  # signs out every device still holding an old token
    cancel_email_change(user)
    refresh_tokens.revoke_user(db, user.id)
    user.reset_token = None
    user.reset_token_expires = None
    user.login_failed_attempts = 0
    user.login_locked_until = None
    db.commit()
    return {"message": "Password reset successfully. You can now log in."}


# ── Profile ───────────────────────────────────────────────────────────────────


@router.get("/me", response_model=UserRead)
def read_current_user(current_user: User = Depends(get_authenticated_user)) -> UserRead:
    return UserRead.model_validate(current_user)


# Open to an imported account still on its shared password: it reads that screen too.
@router.put("/me/language", response_model=UserRead)
def update_language(
    payload: LanguageUpdate,
    current_user: User = Depends(get_authenticated_user),
    db: Session = Depends(get_db),
) -> UserRead:
    current_user.language = payload.language
    db.commit()
    db.refresh(current_user)
    return UserRead.model_validate(current_user)


@router.put("/me/email-alerts", response_model=UserRead)
def update_email_alerts(
    payload: EmailAlertsUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    current_user.email_alerts = payload.email_alerts
    db.commit()
    db.refresh(current_user)
    return UserRead.model_validate(current_user)


@router.get("/me/export")
@limiter.limit(scaled("5/minute"))
def export_my_data(
    request: Request,
    current_user: User = Depends(get_authenticated_user),
    db: Session = Depends(get_db),
) -> JSONResponse:
    """Download my data: everything stored about the signed-in user, as one JSON file."""
    return JSONResponse(
        data_export.build_export(db, current_user),
        headers={
            "Content-Disposition": 'attachment; filename="smartagri-my-data.json"',
            "Cache-Control": "no-store",
        },
    )


@router.put("/me", response_model=UserRead)
@limiter.limit(scaled("10/minute"))
def update_profile(
    request: Request,
    payload: UserUpdate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    if payload.full_name is not None:
        current_user.full_name = payload.full_name
    new_email = normalize_email(payload.email) if payload.email is not None else None
    code = None
    if new_email is not None and new_email != current_user.email:
        # A borrowed session must not be able to move the account to another inbox.
        if not verify_password(payload.current_password or "", current_user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect"
            )
        existing = get_user_by_email(db, new_email)
        if existing is not None and existing.id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Email is already in use"
            )
        # With e-mail switched off no code can arrive; registration skips it there too.
        if email_is_enabled():
            code = start_email_change(current_user, new_email)
        else:
            apply_email_change(current_user, new_email)
    if "profile_image" in payload.model_fields_set:
        try:
            current_user.profile_image = store_image(payload.profile_image)
        except ImageTooLargeError as exc:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=str(exc)
            ) from exc
        except InvalidImageError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if "phone_number" in payload.model_fields_set:
        current_user.phone_number = payload.phone_number
    db.commit()
    db.refresh(current_user)
    if code:
        # Only to the new address, and only after everything else was accepted.
        queue_email(
            background_tasks,
            send_email_change_email,
            current_user.pending_email,
            current_user.full_name,
            code,
            current_user.language,
        )
    return UserRead.model_validate(current_user)


# Six digits, so guesses have to be rate-limited, as for registration.
@router.post("/me/email/confirm", response_model=UserRead)
@limiter.limit("10/minute")
def confirm_email_change(
    request: Request,
    payload: EmailChangeCode,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    if current_user.pending_email is None or not check_code(db, current_user, payload.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )
    # Someone may have registered the address since the code was sent.
    in_use = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already in use")
    if get_user_by_email(db, current_user.pending_email) is not None:
        raise in_use
    apply_email_change(current_user, current_user.pending_email)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise in_use from exc
    db.refresh(current_user)
    return UserRead.model_validate(current_user)


@router.delete("/me/email/pending", response_model=UserRead)
def discard_email_change(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    cancel_email_change(current_user)
    db.commit()
    db.refresh(current_user)
    return UserRead.model_validate(current_user)


class PasswordChangeResponse(UserRead):
    access_token: str
    token_type: str = "bearer"


@router.put("/me/password", response_model=PasswordChangeResponse)
def change_password(
    response: Response,
    payload: PasswordChange,
    current_user: User = Depends(get_authenticated_user),
    db: Session = Depends(get_db),
) -> PasswordChangeResponse:
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect"
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The new password must be different from the current one",
        )
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.must_change_password = False
    cancel_email_change(current_user)
    # Signs out every other device. This one gets a fresh pair in the response
    # so it stays logged in.
    current_user.token_version += 1
    refresh_cookie = refresh_tokens.restart_session(db, current_user)
    db.commit()
    db.refresh(current_user)
    refresh_tokens.set_cookie(response, refresh_cookie)
    return PasswordChangeResponse(
        **UserRead.model_validate(current_user).model_dump(),
        access_token=new_access_token(current_user),
    )


@router.delete("/me", response_model=UserRead)
def delete_account(
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    """Ask for the account to be deleted after the grace period."""
    # The startup hook recreates a missing admin with the default password,
    # so an admin deleting themselves would quietly reset the admin login.
    if current_user.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The administrator account cannot be deleted",
        )
    try:
        started = account_deletion.request_deletion(db, current_user.id)
    except account_deletion.OpenOrdersError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="OPEN_ORDERS") from exc
    db.refresh(current_user)
    if started:
        queue_email(
            background_tasks,
            send_account_deletion_email,
            current_user.email,
            current_user.full_name,
            current_user.deletion_scheduled_for.astimezone(SRI_LANKA).date().isoformat(),
            current_user.language,
        )
    return UserRead.model_validate(current_user)


@router.post("/me/keep", response_model=UserRead)
def keep_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    """Cancel a deletion during its grace period."""
    account_deletion.keep_account(db, current_user.id)
    db.refresh(current_user)
    return UserRead.model_validate(current_user)
