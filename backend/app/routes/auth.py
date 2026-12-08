from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError

from app.core.api_responses import (
    CONFLICT,
    FORBIDDEN,
    RATE_LIMITED,
    UNAUTHORIZED,
    VALIDATION,
    merge,
)
from app.core.dependencies import CurrentUser, DatabaseSession, require_roles
from app.core.rate_limit import rate_limit
from app.models.user import User, UserRole
from app.schemas.auth import (
    RefreshTokenRequest,
    TokenResponse,
    UserLogin,
    UserRegister,
    UserResponse,
)
from app.services.auth_service import (
    authenticate_user,
    get_user_by_email,
    get_user_from_refresh_token,
    issue_token_pair,
    register_user,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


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
        return register_user(db, data)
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


@router.get(
    "/admin-check",
    responses=merge(UNAUTHORIZED, FORBIDDEN),
)
def admin_check(user: Annotated[User, Depends(require_roles(UserRole.ADMIN))]):
    return {"message": "Admin access granted", "role": user.role}
