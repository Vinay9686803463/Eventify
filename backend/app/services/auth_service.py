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
    return db.scalar(select(User).where(User.email == normalize_email(email)))


def get_user_by_id(db: Session, user_id: int) -> User | None:
    return db.get(User, user_id)


def register_user(db: Session, data: UserRegister) -> User:
    user = User(
        full_name=" ".join(data.full_name.split()),
        email=normalize_email(str(data.email)),
        password_hash=hash_password(data.password),
        role=UserRole.ATTENDEE.value,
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
    user_id = int(str(payload["sub"]))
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


def update_profile(db: Session, user: User, data) -> User:
    """Update the signed-in user's own profile (name only)."""
    if data.full_name is not None:
        user.full_name = data.full_name
    db.commit()
    db.refresh(user)
    return user


def change_password(db: Session, user: User, data) -> User:
    """Change password after verifying the current one.

    Raises a generic 401 without revealing which part failed beyond the
    fact that the current password did not match.
    """
    from fastapi import HTTPException, status

    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )
    user.password_hash = hash_password(data.new_password)
    db.commit()
    db.refresh(user)
    return user


def list_users_admin(
    db: Session,
    *,
    search: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    page: int = 1,
    page_size: int = 20,
):
    """Admin-only paginated user listing with optional filters."""
    from sqlalchemy import func

    from app.schemas.pagination import Page

    statement = select(User)
    if search:
        like = f"%{search}%"
        statement = statement.where(User.full_name.ilike(like) | User.email.ilike(like))
    if role:
        statement = statement.where(User.role == role)
    if is_active is not None:
        statement = statement.where(User.is_active.is_(is_active))

    total = db.scalar(select(func.count()).select_from(statement.subquery())) or 0
    items = list(
        db.scalars(
            statement.order_by(User.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return Page.build(items=items, total=int(total), page=page, page_size=page_size)


def admin_update_user(db: Session, *, actor: User, target_id: int, data) -> User:
    """Admin-only user update with self-protection guards."""
    from fastapi import HTTPException, status

    target = get_user_by_id(db, target_id)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
        )
    if target.id == actor.id and (
        (data.role is not None and data.role != actor.role) or data.is_active is False
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Administrators cannot demote or deactivate their own account",
        )
    demotes_admin = (
        target.role == UserRole.ADMIN.value
        and target.is_active
        and (
            (data.role is not None and data.role != UserRole.ADMIN.value)
            or data.is_active is False
        )
    )
    if demotes_admin:
        # Lock all active-admin rows before counting so two concurrent
        # demotions cannot both pass the check and leave zero admins.
        # (PostgreSQL honors FOR UPDATE; SQLite test DB ignores it.)
        from sqlalchemy import func
        from sqlalchemy import select as _select

        locked_admin_ids = list(
            db.scalars(
                _select(User.id)
                .where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
                .with_for_update()
            )
        )
        active_admins = len(locked_admin_ids) or (
            db.scalar(
                _select(func.count())
                .select_from(User)
                .where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
            )
            or 0
        )
        if active_admins <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot demote or deactivate the last active administrator",
            )
    if data.full_name is not None:
        target.full_name = data.full_name
    if data.role is not None:
        target.role = data.role.value if hasattr(data.role, "value") else data.role
    if data.is_active is not None:
        target.is_active = data.is_active
    db.commit()
    db.refresh(target)
    return target
