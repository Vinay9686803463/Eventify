
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.models.user import User
from app.schemas.auth import UserRegister

DUMMY_HASH = hash_password("eventify-dummy-password")


def get_user_by_email(db: Session, email: str):
    return db.scalar(
        select(User).where(
            User.email == email.strip().lower()
        )
    )


def register_user(db: Session, data: UserRegister):
    user = User(
        full_name=data.full_name.strip(),
        email=data.email.lower(),
        password_hash=hash_password(data.password),
        role="attendee",
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return user


def authenticate_user(
    db: Session,
    email: str,
    password: str,
):
    user = get_user_by_email(db, email)

    password_hash = (
        user.password_hash if user else DUMMY_HASH
    )

    valid_password = verify_password(
        password,
        password_hash,
    )

    if not user or not valid_password:
        return None

    if not user.is_active:
        return None

    return user


