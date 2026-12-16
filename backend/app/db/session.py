import socket
from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings


def _force_ipv4_url(database_url: str) -> str:
    """Rewrite the URL host to an IPv4 address (keeping ``host=`` for TLS).

    Some networks have DNS64/aaaa-first resolution but no working IPv6
    route; libpq then stalls on unreachable IPv6 addresses until the
    connect timeout. Pinning hostaddr to an A record avoids those stalls
    while ``host=<hostname>`` preserves certificate verification/SNI.
    Falls back to the original URL if resolution fails.
    """
    if not database_url.startswith("postgresql"):
        return database_url
    parsed = urlparse(database_url)
    host = parsed.hostname
    if not host:
        return database_url
    try:
        infos = socket.getaddrinfo(host, parsed.port or 5432, type=socket.SOCK_STREAM)
    except OSError:
        return database_url
    ipv4 = next((i[4][0] for i in infos if i[0] == socket.AF_INET), None)
    if not ipv4:
        return database_url
    netloc_parts = []
    if parsed.username:
        auth = parsed.username
        if parsed.password:
            auth += f":{parsed.password}"
        netloc_parts.append(auth + "@")
    netloc_parts.append(ipv4)
    if parsed.port:
        netloc_parts.append(f":{parsed.port}")
    query = dict(parse_qsl(parsed.query))
    query.setdefault("host", host)
    replaced = parsed._replace(netloc="".join(netloc_parts), query=urlencode(query))
    return urlunparse(replaced)


def _engine_options(database_url: str) -> dict:
    options: dict = {
        "pool_pre_ping": True,
        # Recycle before Neon/serverless idle disconnects; keep modest.
        "pool_recycle": 300,
    }

    # Psycopg supports a connect timeout; SQLite's DBAPI does not.
    if database_url.startswith("postgresql"):
        options.update(
            {
                "pool_size": settings.db_pool_size,
                "max_overflow": settings.db_max_overflow,
                # Fail fast instead of hanging until the frontend 15s abort.
                "pool_timeout": settings.db_pool_timeout_seconds,
                "connect_args": {
                    "connect_timeout": 10,
                    # NOTE: do not pass statement_timeout via startup
                    # "options" — Neon's pooled endpoint rejects it
                    # ("unsupported startup parameter"). It is applied
                    # per-transaction with SET LOCAL below instead.
                },
            }
        )

    return options


engine: Engine = create_engine(
    _force_ipv4_url(settings.database_url),
    **_engine_options(settings.database_url),
)


if settings.database_url.startswith("postgresql"):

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
