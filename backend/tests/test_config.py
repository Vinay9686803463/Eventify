import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_postgresql_url_is_upgraded_to_psycopg3():
    settings = Settings(
        _env_file=None,
        DATABASE_URL="postgresql://user:password@localhost/eventify",
        EVENTIFY_JWT_SECRET="x" * 40,
    )

    assert settings.database_url == (
        "postgresql+psycopg://user:password@localhost/eventify"
    )


def test_legacy_postgres_url_is_normalized():
    settings = Settings(
        _env_file=None,
        DATABASE_URL="postgres://user:password@localhost/eventify",
        EVENTIFY_JWT_SECRET="x" * 40,
    )

    assert settings.database_url == (
        "postgresql+psycopg://user:password@localhost/eventify"
    )


def test_existing_psycopg_url_is_preserved():
    url = "postgresql+psycopg://user:password@localhost/eventify"
    settings = Settings(
        _env_file=None,
        DATABASE_URL=url,
        EVENTIFY_JWT_SECRET="x" * 40,
    )

    assert settings.database_url == url


def test_short_jwt_secret_is_rejected():
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            DATABASE_URL="sqlite+pysqlite:///:memory:",
            EVENTIFY_JWT_SECRET="too-short",
        )


def test_cors_origins_include_frontend_and_extras():
    settings = Settings(
        _env_file=None,
        DATABASE_URL="sqlite+pysqlite:///:memory:",
        EVENTIFY_JWT_SECRET="x" * 40,
        FRONTEND_URL="http://localhost:5173/",
        CORS_ORIGINS="https://app.example.com, https://admin.example.com",
    )

    # The local-dev loopback alias (127.0.0.1) is added only for the
    # default localhost development origin.
    assert settings.cors_origins == [
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "https://admin.example.com",
        "https://app.example.com",
    ]


def test_cors_origins_no_loopback_alias_for_production_origin():
    settings = Settings(
        _env_file=None,
        DATABASE_URL="sqlite+pysqlite:///:memory:",
        EVENTIFY_JWT_SECRET="x" * 40,
        FRONTEND_URL="https://eventify.example.com",
    )
    assert settings.cors_origins == ["https://eventify.example.com"]
