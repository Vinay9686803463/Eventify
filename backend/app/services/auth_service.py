from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    get_dummy_hash,
    hash_password,
    verify_password,
)
from app.models.user import User, UserRole
from app.schemas.auth import UserRegister
from app.utils.email import normalize_email


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(
        select(User).where(User.email == normalize_email(email))
    )


def get_user_by_id(db: Session, user_id: UUID) -> User | None:
    return db.get(User, user_id)


def register_user(db: Session, data: UserRegister) -> User:
    user = User(
        full_name=" ".join(data.full_name.split()),
        email=normalize_email(str(data.email)),
        password_hash=hash_password(data.password),
        role=UserRole.CUSTOMER.value,
        is_active=True,
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return user


def authenticate_user(
    db: Session,
    email: str,
    password: str,
) -> User | None:
    user = get_user_by_email(db, email)

    # Always perform a hash comparison so response timing does not reveal
    # whether the email address exists.
    password_hash = user.password_hash if user else get_dummy_hash()
    valid_password = verify_password(password, password_hash)

    if user is None or not valid_password:
        return None

    if not user.is_active:
        return None

    return user


def get_user_from_refresh_token(
    db: Session,
    refresh_token: str,
) -> User | None:
    payload = decode_refresh_token(refresh_token)
    user_id = UUID(str(payload["sub"]))
    user = get_user_by_id(db, user_id)

    if user is None or not user.is_active:
        return None

    return user


def issue_token_pair(user: User) -> dict:
    return {
        "access_token": create_access_token(user.id),
        "refresh_token": create_refresh_token(user.id),
        "token_type": "bearer",
        "expires_in": settings.access_token_expire_seconds,
    }


__all__ = [
    "authenticate_user",
    "get_user_by_email",
    "get_user_by_id",
    "get_user_from_refresh_token",
    "issue_token_pair",
    "register_user",
]
