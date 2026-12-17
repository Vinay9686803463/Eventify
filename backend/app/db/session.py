import socket
from collections.abc import Generator

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings


def _resolve_ipv4(host: str, port: int) -> str | None:
    """Resolve an IPv4 address for *host* (best-effort).

    Returns None on failure so callers can fall back to normal DNS
    resolution. This is called per-connection (not once at import) so
    DNS changes / Neon endpoint moves are picked up naturally.
    """
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError:
        return None
    return next((i[4][0] for i in infos if i[0] == socket.AF_INET), None)


def _engine_options(database_url: str) -> dict:
    options: dict = {
        "pool_pre_ping": True,
        "hide_parameters": True,
    }

    # Psycopg supports a connect timeout; SQLite's DBAPI does not.
    if database_url.startswith("postgresql"):
        options["connect_args"] = {
            "connect_timeout": 10,
            # NOTE: do not pass statement_timeout via startup
            # "options" — Neon's pooled endpoint rejects it
            # ("unsupported startup parameter"). It is applied
            # per-transaction with SET LOCAL below instead.
        }
        if settings.db_null_pool:
            # Serverless (Vercel): no persistent pool across frozen invocations.
            # Use Neon's connection pooler endpoint for best results.
            options["poolclass"] = NullPool
        else:
            options.update(
                {
                    # Recycle before Neon/serverless idle disconnects; keep modest.
                    "pool_recycle": 300,
                    "pool_size": settings.db_pool_size,
                    "max_overflow": settings.db_max_overflow,
                    # Fail fast instead of hanging until the frontend 15s abort.
                    "pool_timeout": settings.db_pool_timeout_seconds,
                }
            )

    return options


engine: Engine = create_engine(
    settings.database_url,
    **_engine_options(settings.database_url),
)


if settings.database_url.startswith("postgresql"):

    @event.listens_for(engine, "do_connect")
    def _prefer_ipv4(dialect, conn_rec, cargs, cparams):
        """Prefer an IPv4 hostaddr while preserving TLS hostname (SNI).

        Some networks resolve the Neon host to AAAA first but have no
        working IPv6 route, which makes libpq stall until connect timeout.
        We resolve an A record at *connect time* (not import time) so DNS
        changes are respected, then pass it as ``hostaddr`` while keeping
        ``host`` for certificate verification. On resolution failure we
        return None to let the driver use its normal resolution.
        """
        host = cparams.get("host")
        if not host or host.startswith("/") or cparams.get("hostaddr"):
            return None
        # cparams may carry port as int or string
        try:
            port = int(cparams.get("port") or 5432)
        except (TypeError, ValueError):
            port = 5432
        ipv4 = _resolve_ipv4(host, port)
        if not ipv4:
            return None
        cparams["hostaddr"] = ipv4
        # Return None to let SQLAlchemy/driver proceed with mutated cparams.
        return None

    @event.listens_for(engine, "begin")
    def _set_statement_timeout(connection):
        """Bound each transaction's server-side execution time.

        SET LOCAL is transaction-scoped, so it is safe through Neon's
        pooled endpoint (unlike startup-packet options).
        """
        connection.execute(text("SET LOCAL statement_timeout = '15000ms'"))


SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session]:
    """Provide a request-scoped database session."""
    db = SessionLocal()

    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def dispose_engine() -> None:
    """Release pooled connections during application shutdown."""
    engine.dispose()
