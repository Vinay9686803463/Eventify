import logging
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError

from app.core.api_responses import (
    CONFLICT,
    FORBIDDEN,
    NOT_FOUND,
    RATE_LIMITED,
    UNAUTHORIZED,
    VALIDATION,
    merge,
)
from app.core.dependencies import AdminUser, CurrentUser, DatabaseSession, require_roles
from app.core.rate_limit import rate_limit, rate_limit_api
from app.models.user import User, UserRole
from app.schemas.auth import (
    AdminUserUpdate,
    ForgotPasswordRequest,
    PasswordChange,
    ProfileUpdate,
    RefreshTokenRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserLogin,
    UserRegister,
    UserResponse,
    VerifyEmailConfirm,
)
from app.schemas.pagination import Page, PaginationParams
from app.services import email_service
from app.services.auth_service import (
    admin_update_user,
    authenticate_user,
    change_password,
    confirm_email_verification,
    create_email_verification_token,
    create_password_reset_token,
    get_user_by_email,
    get_user_from_refresh_token,
    issue_token_pair,
    list_users_admin,
    register_user,
    request_password_reset,
    reset_password_with_token,
    update_profile,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])
logger = logging.getLogger(__name__)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses=merge(CONFLICT, RATE_LIMITED, VALIDATION),
    dependencies=[Depends(rate_limit)],
)
def register(data: UserRegister, db: DatabaseSession):
    if get_user_by_email(db, data.email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email already registered"
        )
    try:
        user = register_user(db, data)
        try:
            token = create_email_verification_token(user)
            email_service.send_email_verification_email(user=user, token=token)
        except Exception:
            logger.warning("Could not prepare registration verification")
        email_service.send_welcome_email(user=user)
        return user
    except IntegrityError as exc:
        db.rollback()
        if get_user_by_email(db, data.email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Email already registered"
            ) from exc
        raise


@router.post(
    "/login",
    response_model=TokenResponse,
    responses=merge(UNAUTHORIZED, RATE_LIMITED, VALIDATION),
    dependencies=[Depends(rate_limit)],
)
def login(data: UserLogin, db: DatabaseSession):
    user = authenticate_user(db, data.email, data.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return TokenResponse(**issue_token_pair(user))


@router.post(
    "/refresh",
    response_model=TokenResponse,
    responses=merge(UNAUTHORIZED, RATE_LIMITED, VALIDATION),
    dependencies=[Depends(rate_limit)],
)
def refresh(data: RefreshTokenRequest, db: DatabaseSession):
    try:
        user = get_user_from_refresh_token(db, data.refresh_token)
    except (jwt.InvalidTokenError, ValueError, KeyError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return TokenResponse(**issue_token_pair(user))


@router.get("/me", response_model=UserResponse, responses=UNAUTHORIZED)
def profile(user: CurrentUser):
    return user


@router.post(
    "/logout",
    summary="Log out (client discards tokens)",
    dependencies=[Depends(rate_limit_api)],
    description=(
        "Stateless JWT logout: the server acknowledges and the client "
        "must discard its access/refresh tokens. Refresh tokens are "
        "additionally bound to the password fingerprint, so a password "
        "change invalidates outstanding sessions."
    ),
    responses=merge(UNAUTHORIZED),
)
def logout(user: CurrentUser):
    return {"message": "Logged out"}


@router.get(
    "/admin-check",
    responses=merge(UNAUTHORIZED, FORBIDDEN),
)
def admin_check(user: Annotated[User, Depends(require_roles(UserRole.ADMIN))]):
    return {"message": "Admin access granted", "role": user.role}


@router.patch(
    "/me",
    response_model=UserResponse,
    summary="Update my profile",
    dependencies=[Depends(rate_limit_api)],
    responses=merge(UNAUTHORIZED, VALIDATION),
)
def update_my_profile(data: ProfileUpdate, db: DatabaseSession, user: CurrentUser):
    return update_profile(db, user, data)


@router.post(
    "/change-password",
    response_model=UserResponse,
    summary="Change my password",
    responses=merge(UNAUTHORIZED, VALIDATION),
    dependencies=[Depends(rate_limit)],
)
def change_my_password(data: PasswordChange, db: DatabaseSession, user: CurrentUser):
    return change_password(db, user, data)


@router.get(
    "/users",
    response_model=Page[UserResponse],
    summary="List users (admin only)",
    responses=merge(UNAUTHORIZED, FORBIDDEN, VALIDATION),
)
def list_users(
    db: DatabaseSession,
    user: AdminUser,
    pagination: Annotated[PaginationParams, Query()],
    search: str | None = Query(default=None, max_length=120),
    role: str | None = Query(default=None, max_length=30),
    is_active: bool | None = Query(default=None),
):
    return list_users_admin(
        db,
        search=search,
        role=role,
        is_active=is_active,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.patch(
    "/users/{user_id}",
    response_model=UserResponse,
    summary="Update a user (admin only)",
    dependencies=[Depends(rate_limit_api)],
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND, VALIDATION),
)
def update_user(
    user_id: int,
    data: AdminUserUpdate,
    db: DatabaseSession,
    user: AdminUser,
):
    return admin_update_user(db, actor=user, target_id=user_id, data=data)


@router.post(
    "/forgot-password",
    summary="Request a password reset (generic response)",
    description=(
        "Always returns the same generic message whether or not the "
        "account exists, preventing account enumeration. Reset tokens "
        "are single-use (bound to the current password hash) and expire "
        "after 15 minutes. Delivery uses the configured SMTP provider; "
        "when none is configured nothing is sent and no token is "
        "exposed in the response."
    ),
    responses=merge(VALIDATION, RATE_LIMITED),
    dependencies=[Depends(rate_limit)],
)
def forgot_password(data: ForgotPasswordRequest, db: DatabaseSession):
    user = request_password_reset(db, data.email)
    if user is not None:
        try:
            token = create_password_reset_token(user)
            email_service.send_password_reset_email(user=user, token=token)
        except Exception:
            # A preparation error must not reveal whether this account exists.
            logger.warning("Could not prepare password reset")
    return {
        "message": (
            "If the account is eligible, check your inbox and spam folder "
            "for a reset link. The link expires in 15 minutes."
        )
    }


@router.post(
    "/reset-password",
    summary="Reset password with a single-use token",
    responses=merge(VALIDATION, RATE_LIMITED),
    dependencies=[Depends(rate_limit)],
)
def reset_password(data: ResetPasswordRequest, db: DatabaseSession):
    reset_password_with_token(db, data.token, data.new_password)
    return {"message": "Password has been reset. Please sign in."}


@router.post(
    "/verify-email/request",
    summary="Request a verification email (resend)",
    responses=merge(UNAUTHORIZED, FORBIDDEN, RATE_LIMITED),
    dependencies=[Depends(rate_limit)],
)
def request_verification_email(user: CurrentUser):
    if user.email_verified:
        return {"message": "Your email is already verified."}
    token = create_email_verification_token(user)
    if not email_service.send_email_verification_email(user=user, token=token):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Verification email is unavailable. Please try again later.",
        )
    return {"message": "Verification requested. Check your inbox and spam folder."}


@router.post(
    "/verify-email/confirm",
    response_model=UserResponse,
    summary="Confirm email verification with a token",
    responses=merge(VALIDATION, RATE_LIMITED),
    dependencies=[Depends(rate_limit)],
)
def confirm_verification(data: VerifyEmailConfirm, db: DatabaseSession):
    return confirm_email_verification(db, data.token)
