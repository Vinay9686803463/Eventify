import logging
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError

logger = logging.getLogger(__name__)


def as_aware(value: datetime) -> datetime:
    """Attach UTC to naive datetimes (SQLite drops timezone information)."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)

    return value


def commit(db: Session, *, conflict_message: str) -> None:
    """Commit a transaction and translate database failures into AppError."""
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            conflict_message,
            status_code=409,
            code="conflict",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Database transaction failed")
        raise AppError(
            "Database operation failed",
            status_code=500,
            code="internal_error",
        ) from exc


def not_found(entity: str) -> AppError:
    return AppError(
        f"{entity} not found",
        status_code=404,
        code="not_found",
    )


def invalid(message: str) -> AppError:
    return AppError(message, status_code=400, code="bad_request")


def conflict(message: str) -> AppError:
    return AppError(message, status_code=409, code="conflict")


def forbidden(message: str = "Insufficient permissions") -> AppError:
    return AppError(
        message,
        status_code=403,
        code="forbidden",
    )
