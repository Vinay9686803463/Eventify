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


def test_cors_origins_accepts_json_array():
    settings = Settings(
        _env_file=None,
        DATABASE_URL="sqlite+pysqlite:///:memory:",
        EVENTIFY_JWT_SECRET="x" * 40,
        FRONTEND_URL="https://eventify-frontend.vercel.app",
        FRONTEND_BASE_URL="https://eventify-frontend.vercel.app",
        CORS_ORIGINS='["https://eventify-frontend.vercel.app"]',
    )
    assert settings.cors_origins == ["https://eventify-frontend.vercel.app"]


def test_cors_origins_rejects_invalid_json_array():
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            DATABASE_URL="sqlite+pysqlite:///:memory:",
            EVENTIFY_JWT_SECRET="x" * 40,
            CORS_ORIGINS='["*"]',
        )


@pytest.mark.parametrize(
    "origin",
    [
        "*",
        "http://external.example",
        "https://host.example/path",
        "https://*.example",
        "https://account@host.example",
        "https://host.example?key=test",
    ],
)
def test_invalid_extra_origins_rejected(origin):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, CORS_ORIGINS=f"https://app.example,{origin}")


def _production(**changes):
    config = {
        "APP_ENV": "production",
        "DATABASE_URL": "postgresql://db.example/eventify?sslmode=require",
        "FRONTEND_BASE_URL": "https://app.example",
        "CORS_ORIGINS": "https://app.example",
        "AUTH_RATE_LIMIT_ENABLED": True,
        "API_RATE_LIMIT_ENABLED": True,
        "DEBUG": False,
    }
    return Settings(_env_file=None, **(config | changes))


@pytest.mark.parametrize(
    "invalid",
    [
        {"DEBUG": True},
        {"DATABASE_URL": "postgresql://db.example/app?sslmode=disable"},
        {"DATABASE_URL": "postgresql://db.example/app?sslmode=disable&sslmode=require"},
        {"FRONTEND_BASE_URL": "http://127.0.0.1:3000"},
        {"CORS_ORIGINS": "https://localhost:1234"},
        {"JWT_ALGORITHM": "none"},
        {"AUTH_RATE_LIMIT_ENABLED": False},
        {"API_RATE_LIMIT_ENABLED": False},
        {"EVENTIFY_QR_SECRET": "short"},
    ],
)
def test_unsafe_production_configuration_rejected(invalid):
    with pytest.raises(ValidationError):
        _production(**invalid)


def test_production_origin_boundary(monkeypatch):
    from fastapi.testclient import TestClient

    import main

    monkeypatch.setattr(main, "settings", _production())
    with TestClient(main.create_app(), base_url="https://api.example") as client:
        for origin in ("https://app.example", "https://app.example.evil", "null"):
            headers = {
                "Origin": origin,
                "Access-Control-Request-Method": "PATCH",
                "Access-Control-Request-Headers": "authorization,content-type",
            }
            preflight = client.options("/api/v1/auth/me", headers=headers)
            denied = client.get("/api/v1/auth/me", headers={"Origin": origin})
            assert denied.status_code == 401
            assert "max-age=" in denied.headers["strict-transport-security"]
            assert denied.headers["www-authenticate"] == "Bearer"
            expected = origin if origin == "https://app.example" else None
            assert preflight.status_code == (200 if expected else 400)
            for r in (preflight, denied):
                assert r.headers.get("access-control-allow-origin") == expected
