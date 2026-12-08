from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import (
    HTTPAuthorizationCredentials,
    HTTPBearer,
)
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User, UserRole

bearer_scheme = HTTPBearer(auto_error=False)

DatabaseSession = Annotated[Session, Depends(get_db)]


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired access token",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _resolve_user(
    credentials: HTTPAuthorizationCredentials,
    db: Session,
) -> User:
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(str(payload["sub"]))
    except (jwt.InvalidTokenError, ValueError, KeyError) as exc:
        raise _unauthorized() from exc

    user = db.get(User, user_id)

    if user is None or not user.is_active:
        raise _unauthorized()

    return user


def get_current_user(
    credentials: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(bearer_scheme),
    ],
    db: DatabaseSession,
) -> User:
    if credentials is None:
        raise _unauthorized()

    return _resolve_user(credentials, db)


def get_optional_user(
    credentials: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(bearer_scheme),
    ],
    db: DatabaseSession,
) -> User | None:
    """Return the caller when a valid token is supplied, otherwise ``None``."""
    if credentials is None:
        return None

    return _resolve_user(credentials, db)


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]


def require_roles(*roles: str | UserRole):
    """Build a dependency that allows only the supplied roles."""
    allowed_roles = {
        role.value if isinstance(role, UserRole) else role for role in roles
    }

    def check_role(user: CurrentUser) -> User:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )

        return user

    return check_role


AdminUser = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
OrganizerUser = Annotated[
    User,
    Depends(require_roles(UserRole.ORGANIZER, UserRole.ADMIN)),
]
