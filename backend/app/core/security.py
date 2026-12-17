"""Password hashing and JWT helpers.

New password hashes use Argon2id (via ``pwdlib``). Existing Argon2id hashes
continue to verify, and the Werkzeug ``scrypt``/``pbkdf2`` hashes created by
earlier versions of the project remain accepted so no account is locked out.
"""

import hashlib
import hmac
import logging
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
from pwdlib import PasswordHash
from werkzeug.security import check_password_hash

from app.core.config import settings

logger = logging.getLogger(__name__)

ALGORITHM = settings.jwt_algorithm
ACCESS_TOKEN_EXPIRE_MINUTES = settings.access_token_expire_minutes
REFRESH_TOKEN_EXPIRE_DAYS = settings.refresh_token_expire_days

_password_hasher = PasswordHash.recommended()
_dummy_hash: str | None = None


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def get_dummy_hash() -> str:
    """Return a stable dummy hash used to equalise failed-login timing."""
    global _dummy_hash

    if _dummy_hash is None:
        _dummy_hash = hash_password("eventify-dummy-password-not-a-user")

    return _dummy_hash


def _verify_argon2_hash(plain_password: str, hashed_password: str) -> bool:
    try:
        return _password_hasher.verify(plain_password, hashed_password)
    except Exception:  # pragma: no cover - defensive against malformed hashes
        logger.warning("Could not verify Argon2 password hash")
        return False


def _verify_werkzeug_hash(plain_password: str, hashed_password: str) -> bool:
    try:
        return check_password_hash(hashed_password, plain_password)
    except (TypeError, ValueError):  # pragma: no cover - malformed hashes
        logger.warning("Unrecognised legacy password hash format")
        return False


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against an Argon2id or legacy Werkzeug hash."""
    if not plain_password or not hashed_password:
        return False

    if hashed_password.startswith("$argon2"):
        return _verify_argon2_hash(plain_password, hashed_password)

    if hashed_password.startswith(("scrypt:", "pbkdf2:")):
        return _verify_werkzeug_hash(plain_password, hashed_password)

    # Unknown formats are rejected without leaking which formats are supported.
    logger.warning("Unrecognised password hash format")
    return False


def _create_token(
    user_id: int | str,
    token_type: str,
    expires_delta: timedelta,
) -> str:
    now = datetime.now(UTC)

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


def create_access_token(user_id: int | str, claims: dict | None = None) -> str:
    token = _create_token(
        user_id,
        "access",
        timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    if not claims:
        return token
    payload = decode_token(token, expected_type="access")
    payload.update(claims)
    return jwt.encode(payload, settings.eventify_jwt_secret, algorithm=ALGORITHM)


def refresh_fingerprint(password_hash: str) -> str:
    """Bind a refresh token to the user's current password hash.

    Changing the password changes the fingerprint, which invalidates all
    previously issued refresh tokens (stateless revocation).
    """
    digest = hmac.new(
        settings.eventify_jwt_secret.encode(),
        f"refresh:{password_hash}".encode(),
        hashlib.sha256,
    )
    return digest.hexdigest()[:32]


def create_refresh_token(user_id: int | str, password_hash: str | None = None) -> str:
    token = _create_token(
        user_id,
        "refresh",
        timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    )
    if password_hash is None:
        return token
    payload = decode_token(token, expected_type="refresh")
    payload["pwf"] = refresh_fingerprint(password_hash)
    return jwt.encode(payload, settings.eventify_jwt_secret, algorithm=ALGORITHM)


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
