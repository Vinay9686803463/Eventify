from datetime import UTC, datetime, timedelta

import jwt
import pytest
from pwdlib import PasswordHash
from werkzeug.security import generate_password_hash

from app.core.config import settings
from app.core.security import (
    ALGORITHM,
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    hash_password,
    verify_password,
)


def test_new_password_hash_uses_argon2id():
    hashed = hash_password("StrongPassword123")

    assert hashed != "StrongPassword123"
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPassword123", hashed) is True
    assert verify_password("WrongPassword123", hashed) is False


def test_existing_argon2_hash_is_still_verifiable():
    legacy_hash = PasswordHash.recommended().hash("LegacyPassword123")

    assert legacy_hash.startswith("$argon2id$")
    assert verify_password("LegacyPassword123", legacy_hash) is True
    assert verify_password("WrongPassword123", legacy_hash) is False


def test_legacy_scrypt_hash_is_still_verifiable():
    legacy_hash = generate_password_hash("ScryptPassword123", method="scrypt")

    assert legacy_hash.startswith("scrypt:")
    assert verify_password("ScryptPassword123", legacy_hash) is True
    assert verify_password("WrongPassword123", legacy_hash) is False


@pytest.mark.parametrize("hashed", ["", "not-a-hash", None])
def test_invalid_hashes_are_rejected(hashed):
    assert verify_password("StrongPassword123", hashed) is False


def test_access_and_refresh_tokens_have_distinct_types():
    user_id = 123

    access_token = create_access_token(user_id)
    refresh_token = create_refresh_token(user_id)

    access_payload = decode_access_token(access_token)
    refresh_payload = decode_refresh_token(refresh_token)

    assert access_payload["sub"] == str(user_id)
    assert access_payload["type"] == "access"
    assert refresh_payload["type"] == "refresh"
    assert access_payload["jti"] != refresh_payload["jti"]


def test_access_token_is_rejected_by_refresh_decoder():
    token = create_access_token(123)

    with pytest.raises(jwt.InvalidTokenError):
        decode_refresh_token(token)


def test_refresh_token_is_rejected_by_access_decoder():
    token = create_refresh_token(123)

    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(token)


def test_tampered_token_is_rejected():
    token = create_access_token(123)

    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(f"{token}tampered")


def test_expired_token_is_rejected():
    now = datetime.now(UTC)
    payload = {
        "sub": "123",
        "iat": now - timedelta(hours=2),
        "nbf": now - timedelta(hours=2),
        "exp": now - timedelta(hours=1),
        "type": "access",
    }
    token = jwt.encode(
        payload,
        settings.eventify_jwt_secret,
        algorithm=ALGORITHM,
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token)
