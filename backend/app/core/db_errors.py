"""Helpers for translating database errors into safe API responses."""

from __future__ import annotations

from sqlalchemy.exc import ProgrammingError

# Common PostgreSQL/SQLAlchemy markers for schema drift / unapplied migrations.
_SCHEMA_MARKERS = (
    "does not exist",
    "undefinedtable",
    "undefinedcolumn",
    "undefined table",
    "undefined column",
)


def is_schema_not_ready_error(exc: Exception) -> bool:
    """Return True when an exception looks like missing DB schema objects."""
    if not isinstance(exc, ProgrammingError):
        return False
    message = str(exc).lower()
    return any(marker in message for marker in _SCHEMA_MARKERS)
