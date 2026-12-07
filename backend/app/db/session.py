from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings


def _engine_options(database_url: str) -> dict:
    options: dict = {
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }

    # Psycopg supports a connect timeout; SQLite's DBAPI does not.
    if database_url.startswith("postgresql"):
        options["connect_args"] = {"connect_timeout": 10}

    return options


engine: Engine = create_engine(
    settings.database_url,
    **_engine_options(settings.database_url),
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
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
