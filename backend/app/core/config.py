"""Application configuration loaded from environment variables.

The backend keeps all secrets in ``backend/.env``. This module only reads
them; it never writes or logs their values.
"""

from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BASE_DIR / ".env"


class Settings(BaseSettings):
    """Typed application settings.

    Environment variable names are kept intentionally explicit so the
    existing ``.env`` file continues to work without any changes.
    """

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
        populate_by_name=True,
        hide_input_in_errors=True,
    )

    app_name: str = Field(default="Eventify API", alias="APP_NAME")
    app_version: str = Field(default="1.0.0", alias="APP_VERSION")
    debug: bool = Field(default=False, alias="DEBUG")

    database_url: str = Field(alias="DATABASE_URL", repr=False)
    eventify_jwt_secret: str = Field(
        min_length=32,
        alias="EVENTIFY_JWT_SECRET",
        repr=False,
    )

    jwt_algorithm: str = Field(default="HS256", alias="JWT_ALGORITHM")
    access_token_expire_minutes: int = Field(
        default=30,
        ge=1,
        le=24 * 60,
        alias="ACCESS_TOKEN_EXPIRE_MINUTES",
    )
    refresh_token_expire_days: int = Field(
        default=7,
        ge=1,
        le=30,
        alias="REFRESH_TOKEN_EXPIRE_DAYS",
    )

    # Transactional email (SMTP). Provider stays "none" (graceful no-op)
    # until a real SMTP relay is configured in production.
    email_provider: str = Field(default="none", alias="EMAIL_PROVIDER")
    smtp_host: str | None = Field(default=None, alias="SMTP_HOST")
    smtp_port: int = Field(default=587, ge=1, le=65535, alias="SMTP_PORT")
    smtp_username: str | None = Field(default=None, alias="SMTP_USERNAME", repr=False)
    smtp_password: str | None = Field(default=None, alias="SMTP_PASSWORD", repr=False)
    smtp_use_tls: bool = Field(default=True, alias="SMTP_USE_TLS")
    # SMTP_USE_SSL takes precedence for implicit-TLS (port 465). When SSL is
    # enabled we do not also start STARTTLS.
    smtp_use_ssl: bool = Field(default=False, alias="SMTP_USE_SSL")
    # Accept both canonical and legacy/env-example names.
    smtp_from_email: str | None = Field(default=None, alias="SMTP_FROM_EMAIL")
    email_from_address: str | None = Field(default=None, alias="EMAIL_FROM_ADDRESS")
    smtp_from_name: str = Field(default="Eventify", alias="SMTP_FROM_NAME")
    email_from_name: str | None = Field(default=None, alias="EMAIL_FROM_NAME")
    email_reply_to: str | None = Field(default=None, alias="EMAIL_REPLY_TO")

    # Optional DB pool tuning (safe defaults for Neon/Postgres).
    db_pool_size: int = Field(default=5, ge=1, le=20, alias="DB_POOL_SIZE")
    db_max_overflow: int = Field(default=5, ge=0, le=20, alias="DB_MAX_OVERFLOW")
    db_pool_timeout_seconds: int = Field(
        default=15, ge=1, le=60, alias="DB_POOL_TIMEOUT_SECONDS"
    )

    qr_signing_secret: str | None = Field(
        default=None,
        alias="EVENTIFY_QR_SECRET",
        repr=False,
    )
    qr_checkin_early_minutes: int = Field(
        default=120,
        ge=0,
        le=24 * 60,
        alias="QR_CHECKIN_EARLY_MINUTES",
    )
    qr_checkin_late_minutes: int = Field(
        default=180,
        ge=0,
        le=7 * 24 * 60,
        alias="QR_CHECKIN_LATE_MINUTES",
    )

    frontend_url: str = Field(
        default="http://localhost:5173",
        alias="FRONTEND_URL",
    )
    frontend_base_url: str | None = Field(default=None, alias="FRONTEND_BASE_URL")
    cors_origins_raw: str = Field(default="", alias="CORS_ORIGINS")

    # In-process rate limiting foundation. For multiple workers this should
    # be replaced by a shared store (for example Redis).
    auth_rate_limit_enabled: bool = Field(
        default=True,
        alias="AUTH_RATE_LIMIT_ENABLED",
    )
    auth_rate_limit_attempts: int = Field(
        default=10,
        ge=1,
        le=1000,
        alias="AUTH_RATE_LIMIT_ATTEMPTS",
    )
    auth_rate_limit_window_seconds: int = Field(
        default=60,
        ge=1,
        le=3600,
        alias="AUTH_RATE_LIMIT_WINDOW_SECONDS",
    )

    @field_validator("database_url")
    @classmethod
    def normalise_database_url(cls, value: str) -> str:
        """Ensure SQLAlchemy always uses the Psycopg 3 driver."""
        value = value.strip()

        if value.startswith("postgres://"):
            value = value.replace("postgres://", "postgresql://", 1)

        if value.startswith("postgresql://"):
            value = value.replace(
                "postgresql://",
                "postgresql+psycopg://",
                1,
            )

        return value

    @field_validator("frontend_url", "frontend_base_url")
    @classmethod
    def validate_frontend_url(cls, value: str | None, info) -> str | None:
        if info.field_name == "frontend_base_url" and not value:
            return None
        if not value:
            raise ValueError("FRONTEND_URL must not be empty")
        value = value.strip().rstrip("/")
        parsed = urlsplit(value)
        if (
            not parsed.hostname
            or parsed.username is not None
            or parsed.path
            or parsed.port == 0
            or any(c in value for c in "\\?#*%")
            or any(c.isspace() or not c.isprintable() for c in value)
        ):
            raise ValueError("Use a single frontend origin without a path or credentials")
        local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        if parsed.scheme != "https" and not (local and parsed.scheme == "http"):
            raise ValueError("The frontend origin must use HTTPS outside loopback")
        return value

    @field_validator("email_provider")
    @classmethod
    def validate_email_provider(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in ("none", "smtp"):
            raise ValueError("EMAIL_PROVIDER must be 'none' or 'smtp'")
        return normalized

    @property
    def resolved_frontend_url(self) -> str:
        # FRONTEND_BASE_URL is the canonical name; FRONTEND_URL kept for compat.
        return (self.frontend_base_url or self.frontend_url).strip().rstrip("/")

    @property
    def resolved_from_email(self) -> str | None:
        return self.smtp_from_email or self.email_from_address

    @property
    def resolved_from_name(self) -> str:
        return self.email_from_name or self.smtp_from_name or "Eventify"

    @property
    def email_configured(self) -> bool:
        return (
            self.email_provider == "smtp"
            and bool(self.smtp_host)
            and bool(self.resolved_from_email)
        )

    @property
    def cors_origins(self) -> list[str]:
        """Return the explicit list of allowed browser origins."""
        primary = self.resolved_frontend_url
        origins = {primary}
        # Local development is commonly reached via either loopback name;
        # alias them only for the default local-dev origin (never in prod,
        # where the configured frontend origin is the deployed https origin).
        if primary in {"http://localhost:5173", "http://127.0.0.1:5173"}:
            origins.update({"http://localhost:5173", "http://127.0.0.1:5173"})

        for origin in self.cors_origins_raw.split(","):
            origin = origin.strip().rstrip("/")
            if origin:
                origins.add(origin)

        return sorted(origins)

    @property
    def access_token_expire_seconds(self) -> int:
        return self.access_token_expire_minutes * 60


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
