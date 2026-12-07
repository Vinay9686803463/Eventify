"""Password hashing and JWT helpers.

New password hashes are created with Werkzeug (scrypt by default). Hashes
created by the previous ``pwdlib``/Argon2 implementation remain verifiable so
existing accounts keep working after the upgrade.
"""

import logging
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import jwt
from pwdlib import PasswordHash
from werkzeug.security import check_password_hash, generate_password_hash

from app.core.config import settings

logger = logging.getLogger(__name__)

ALGORITHM = settings.jwt_algorithm
ACCESS_TOKEN_EXPIRE_MINUTES = settings.access_token_expire_minutes
REFRESH_TOKEN_EXPIRE_DAYS = settings.refresh_token_expire_days

_legacy_password_hasher = PasswordHash.recommended()
_dummy_hash: str | None = None


def hash_password(password: str) -> str:
    """Hash a plaintext password using Werkzeug's recommended method."""
    return generate_password_hash(
        password,
        method=settings.password_hash_method,
    )


def get_dummy_hash() -> str:
    """Return a stable dummy hash used to equalise failed-login timing."""
    global _dummy_hash

    if _dummy_hash is None:
        _dummy_hash = hash_password("eventify-dummy-password-not-a-user")

    return _dummy_hash


def _verify_legacy_hash(plain_password: str, hashed_password: str) -> bool:
    try:
        return _legacy_password_hasher.verify(
            plain_password,
            hashed_password,
        )
    except Exception:  # pragma: no cover - defensive against bad hashes
        logger.warning("Could not verify legacy password hash", exc_info=True)
        return False


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against either a Werkzeug or legacy Argon2 hash."""
    if not plain_password or not hashed_password:
        return False

    if hashed_password.startswith("$argon2"):
        return _verify_legacy_hash(plain_password, hashed_password)

    try:
        return check_password_hash(hashed_password, plain_password)
    except (TypeError, ValueError):
        logger.warning("Unrecognised password hash format")
        return False


def _create_token(
    user_id: UUID | str,
    token_type: str,
    expires_delta: timedelta,
) -> str:
    now = datetime.now(timezone.utc)

    payload = {
        "sub": str(user_id),
        "iat": now,
        "nbf": now,
        "exp": now + expires_delta,
        "type": token_type,
        "jti": uuid4().hex,
    }

    return jwt.encode(
        payload,
        settings.eventify_jwt_secret,
        algorithm=ALGORITHM,
    )


def create_access_token(user_id: UUID | str) -> str:
    return _create_token(
        user_id,
        "access",
        timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )


def create_refresh_token(user_id: UUID | str) -> str:
    return _create_token(
        user_id,
        "refresh",
        timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    )


def decode_token(
    token: str,
    expected_type: str | None = None,
) -> dict:
    """Decode and validate a JWT, optionally enforcing its token type."""
    payload = jwt.decode(
        token,
        settings.eventify_jwt_secret,
        algorithms=[ALGORITHM],
        options={
            "require": ["sub", "iat", "exp", "type"],
        },
    )

    if expected_type is not None and payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("Unexpected token type")

    return payload


def decode_access_token(token: str) -> dict:
    return decode_token(token, expected_type="access")


def decode_refresh_token(token: str) -> dict:
    return decode_token(token, expected_type="refresh")
