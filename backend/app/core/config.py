"""Application configuration loaded from environment variables.

The backend keeps all secrets in ``backend/.env``. This module only reads
them; it never writes or logs their values.
"""

from functools import lru_cache
from ipaddress import IPv4Network, IPv6Network, ip_network
from pathlib import Path
from typing import Literal
from urllib.parse import parse_qs, urlsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.utils.email import mailbox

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
    app_env: Literal["development", "test", "production"] = Field(
        default="development", alias="APP_ENV"
    )

    database_url: str = Field(alias="DATABASE_URL", repr=False)
    eventify_jwt_secret: str = Field(
        min_length=32,
        alias="EVENTIFY_JWT_SECRET",
        repr=False,
    )

    jwt_algorithm: Literal["HS256", "HS384", "HS512"] = Field(
        default="HS256", alias="JWT_ALGORITHM"
    )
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
    # HTTPS email APIs (e.g. Resend) work on serverless hosts that block
    # outbound SMTP ports. SMTP remains fully supported for local/VM hosting.
    resend_api_key: str | None = Field(default=None, alias="RESEND_API_KEY", repr=False)
    # Serverless runtimes may freeze background threads after the response.
    # Enable inline delivery for Vercel/serverless SMTP deployments. HTTPS
    # providers are always delivered inline and ignore this flag.
    email_inline_delivery: bool = Field(default=False, alias="EMAIL_INLINE_DELIVERY")
    smtp_host: str | None = Field(default=None, alias="SMTP_HOST")
    smtp_port: int = Field(default=587, ge=1, le=65535, alias="SMTP_PORT")
    smtp_username: str | None = Field(default=None, alias="SMTP_USERNAME", repr=False)
    smtp_password: str | None = Field(default=None, alias="SMTP_PASSWORD", repr=False)
    smtp_use_tls: bool = Field(default=True, alias="SMTP_USE_TLS")
    # SMTP_USE_SSL takes precedence for implicit-TLS (port 465). When SSL is
    # enabled we do not also start STARTTLS.
    smtp_use_ssl: bool = Field(default=False, alias="SMTP_USE_SSL")
    # Accept both canonical and legacy/env-example names.
    smtp_from_email: str | None = Field(
        default=None, alias="SMTP_FROM_EMAIL", repr=False
    )
    email_from_address: str | None = Field(
        default=None, alias="EMAIL_FROM_ADDRESS", repr=False
    )
    smtp_from_name: str = Field(default="Eventify", alias="SMTP_FROM_NAME")
    email_from_name: str | None = Field(default=None, alias="EMAIL_FROM_NAME")
    email_reply_to: str | None = Field(default=None, alias="EMAIL_REPLY_TO", repr=False)

    # Optional DB pool tuning (safe defaults for Neon/Postgres).
    db_pool_size: int = Field(default=5, ge=1, le=20, alias="DB_POOL_SIZE")
    db_max_overflow: int = Field(default=5, ge=0, le=20, alias="DB_MAX_OVERFLOW")
    db_pool_timeout_seconds: int = Field(
        default=15, ge=1, le=60, alias="DB_POOL_TIMEOUT_SECONDS"
    )
    # Serverless deployments (e.g. Vercel) should avoid holding pooled
    # connections across frozen invocations. Use Neon's pooled endpoint and
    # enable this to use SQLAlchemy NullPool.
    db_null_pool: bool = Field(default=False, alias="DB_NULL_POOL")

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
    trusted_proxies_raw: str = Field(default="", alias="TRUSTED_PROXIES")
    # For platforms with dynamic proxy IPs (e.g. Vercel), trust this many
    # rightmost XFF hops. 0 disables. Use 1 on Vercel unless a known proxy CIDR
    # is configured in TRUSTED_PROXIES.
    trusted_proxy_hops: int = Field(default=0, ge=0, le=5, alias="TRUSTED_PROXY_HOPS")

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
    # Public write endpoints (registration/reviews/favorites/notifications/admin).
    api_rate_limit_enabled: bool = Field(default=True, alias="API_RATE_LIMIT_ENABLED")
    api_rate_limit_attempts: int = Field(
        default=120, ge=1, le=5000, alias="API_RATE_LIMIT_ATTEMPTS"
    )
    api_rate_limit_window_seconds: int = Field(
        default=60, ge=1, le=3600, alias="API_RATE_LIMIT_WINDOW_SECONDS"
    )
    # "memory" is process-local (dev/single worker). "upstash" uses Upstash
    # Redis REST for distributed serverless rate limiting.
    rate_limit_store: Literal["memory", "upstash"] = Field(
        default="memory", alias="RATE_LIMIT_STORE"
    )
    upstash_redis_rest_url: str | None = Field(
        default=None, alias="UPSTASH_REDIS_REST_URL", repr=False
    )
    upstash_redis_rest_token: str | None = Field(
        default=None, alias="UPSTASH_REDIS_REST_TOKEN", repr=False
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

    @field_validator("trusted_proxies_raw")
    @classmethod
    def validate_proxies(cls, value: str) -> str:
        for item in value.split(","):
            if item.strip() and ip_network(item.strip()).prefixlen == 0:
                raise ValueError("TRUSTED_PROXIES cannot trust the entire internet")
        return value

    @staticmethod
    def _parse_cors_origins(value: str) -> list[str]:
        raw = value.strip()
        if not raw:
            return []
        if raw.startswith("["):
            try:
                import json

                parsed = json.loads(raw)
            except Exception as exc:
                raise ValueError(
                    "CORS_ORIGINS must be a URL or comma-separated URLs"
                ) from exc
            if not isinstance(parsed, list) or not all(
                isinstance(v, str) for v in parsed
            ):
                raise ValueError(
                    "CORS_ORIGINS JSON value must be a list of origin URLs"
                )
            return [v for v in parsed if v.strip()]
        return [v for v in raw.split(",") if v.strip()]

    @field_validator("cors_origins_raw")
    @classmethod
    def validate_cors(cls, value: str, info) -> str:
        for item in cls._parse_cors_origins(value):
            cls.validate_frontend_url(item, info)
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
            raise ValueError(
                "Use a single frontend origin without a path or credentials"
            )
        local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        if parsed.scheme != "https" and not (local and parsed.scheme == "http"):
            raise ValueError("The frontend origin must use HTTPS outside loopback")
        return value

    @field_validator("email_provider")
    @classmethod
    def validate_email_provider(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in ("none", "smtp", "resend"):
            raise ValueError("EMAIL_PROVIDER must be 'none', 'smtp' or 'resend'")
        return normalized

    @field_validator("rate_limit_store")
    @classmethod
    def validate_rate_limit_store(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in ("memory", "upstash"):
            raise ValueError("RATE_LIMIT_STORE must be 'memory' or 'upstash'")
        return normalized

    @model_validator(mode="after")
    def validate_production(self):
        if self.rate_limit_store == "upstash" and not (
            (self.upstash_redis_rest_url or "").strip()
            and (self.upstash_redis_rest_token or "").strip()
        ):
            raise ValueError(
                "RATE_LIMIT_STORE=upstash requires UPSTASH_REDIS_REST_URL "
                "and UPSTASH_REDIS_REST_TOKEN"
            )
        if self.app_env != "production":
            return self
        if (
            self.debug
            or not self.auth_rate_limit_enabled
            or not self.api_rate_limit_enabled
        ):
            raise ValueError("Production requires DEBUG=false and both rate limits")
        for origin in self.cors_origins:
            parsed = urlsplit(origin)
            if parsed.scheme != "https" or parsed.hostname in {
                "localhost",
                "127.0.0.1",
                "::1",
            }:
                raise ValueError("Use deployed HTTPS browser origins in production")
        url = urlsplit(self.database_url)
        modes = parse_qs(url.query, keep_blank_values=True).get("sslmode", [])
        if (
            url.scheme != "postgresql+psycopg"
            or not url.hostname
            or len(modes) != 1
            or modes[0] not in {"require", "verify-ca", "verify-full"}
        ):
            raise ValueError("Production requires PostgreSQL with TLS")
        if self.qr_signing_secret and (
            len(self.qr_signing_secret) < 32
            or self.qr_signing_secret == self.eventify_jwt_secret
        ):
            raise ValueError("Use a distinct, strong QR key or the derived key")
        return self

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
    def gmail_smtp(self) -> bool:
        return (self.smtp_host or "").lower().rstrip(".") in {
            "smtp.gmail.com",
            "smtp.googlemail.com",
        }

    @property
    def smtp_login_password(self) -> str:
        password = self.smtp_password or ""
        # Google displays App Passwords in groups of four.
        return password.replace(" ", "") if self.gmail_smtp else password

    def email_configuration_errors(self) -> list[str]:
        """Do not break application startup when optional email is unavailable."""
        errors = []
        if self.email_provider == "resend":
            if not (self.resend_api_key or "").strip():
                errors.append("Set RESEND_API_KEY.")
            try:
                mailbox(self.resolved_from_email or "")
            except ValueError:
                errors.append(
                    "Set EMAIL_FROM_ADDRESS (or SMTP_FROM_EMAIL) to a valid mailbox."
                )
            return errors
        if self.email_provider != "smtp":
            errors.append("Set EMAIL_PROVIDER=smtp or EMAIL_PROVIDER=resend.")
        if not self.smtp_host or any(c.isspace() for c in self.smtp_host):
            errors.append("Set SMTP_HOST.")
        if not (self.smtp_use_tls or self.smtp_use_ssl):
            errors.append(
                "Enable SMTP_USE_TLS (STARTTLS) or SMTP_USE_SSL (implicit TLS)."
            )
        for key, value in (
            ("SMTP_FROM_EMAIL or EMAIL_FROM_ADDRESS", self.resolved_from_email),
            ("EMAIL_REPLY_TO", self.email_reply_to),
        ):
            if key == "EMAIL_REPLY_TO" and not value:
                continue
            try:
                mailbox(value or "")
            except ValueError:
                errors.append(f"Set {key} to one valid mailbox.")
        username = self.smtp_username or ""
        password = self.smtp_login_password
        if self.gmail_smtp or username or password:
            if not username.strip():
                errors.append("Set SMTP_USERNAME.")
            if not password.strip():
                errors.append("Set SMTP_PASSWORD.")
        if self.gmail_smtp:
            if self.smtp_port != (465 if self.smtp_use_ssl else 587):
                errors.append("Gmail requires port 587 with STARTTLS or 465 with SSL.")
            if username.casefold() != (self.resolved_from_email or "").casefold():
                errors.append("Use the full Gmail SMTP_USERNAME as SMTP_FROM_EMAIL.")
            if not (len(password) == 16 and password.isascii() and password.isalnum()):
                errors.append(
                    "SMTP_PASSWORD must be a 16-character Google App Password."
                )
        return errors

    @property
    def email_configured(self) -> bool:
        return self.email_provider in {"smtp", "resend"} and not (
            self.email_configuration_errors()
        )

    @property
    def trusted_proxies(self) -> list[IPv4Network | IPv6Network]:
        return [
            ip_network(item.strip())
            for item in self.trusted_proxies_raw.split(",")
            if item.strip()
        ]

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

        for origin in self._parse_cors_origins(self.cors_origins_raw):
            origin = origin.strip().rstrip("/")
            if origin:
                origins.add(origin)

        return sorted(origins)

    @property
    def access_token_expire_seconds(self) -> int:
        return self.access_token_expire_minutes * 60

    @property
    def is_production(self) -> bool:
        return not self.debug


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
