
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError

from app.core.dependencies import (
    CurrentUser,
    DatabaseSession,
    require_roles,
)
from app.core.security import create_access_token
from app.models.user import User
from app.schemas.auth import (
    TokenResponse,
    UserLogin,
    UserRegister,
    UserResponse,
)
from app.services.auth_service import (
    authenticate_user,
    get_user_by_email,
    register_user,
)

router = APIRouter(
    prefix="/api/v1/auth",
    tags=["Authentication"],
)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(data: UserRegister, db: DatabaseSession):
    if len(data.full_name.strip()) < 2:
        raise HTTPException(
            status_code=422,
            detail="Full name must contain at least 2 characters",
        )

    if get_user_by_email(db, data.email):
        raise HTTPException(
            status_code=409,
            detail="Email already registered",
        )

    try:
        return register_user(db, data)

    except IntegrityError as exc:
        db.rollback()

        if get_user_by_email(db, data.email):
            raise HTTPException(
                status_code=409,
                detail="Email already registered",
            ) from exc

        raise


@router.post(
    "/login",
    response_model=TokenResponse,
)
def login(data: UserLogin, db: DatabaseSession):
    user = authenticate_user(
        db,
        data.email,
        data.password,
    )

    if user is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return TokenResponse(
        access_token=create_access_token(user.id)
    )


@router.get(
    "/me",
    response_model=UserResponse,
)
def profile(user: CurrentUser):
    return user


@router.get("/admin-check")
def admin_check(
    user: Annotated[
        User,
        Depends(require_roles("admin")),
    ],
):
    return {
        "message": "Admin access granted",
        "role": user.role,
    }

