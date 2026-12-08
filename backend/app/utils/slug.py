import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

_SLUG_PATTERN = re.compile(r"[^a-z0-9]+")
_MAX_SLUG_LENGTH = 200


def slugify(value: str) -> str:
    """Convert arbitrary text into a URL-safe lowercase slug."""
    normalized = unicodedata.normalize("NFKD", value)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
    slug = _SLUG_PATTERN.sub("-", ascii_text.lower()).strip("-")

    return slug[:_MAX_SLUG_LENGTH].strip("-")


def unique_slug(
    db: Session,
    model: type,
    value: str,
    *,
    fallback: str,
    exclude_id: int | None = None,
) -> str:
    """Return a slug that is unique for ``model``.

    A numeric suffix is appended on collision, which keeps URLs readable while
    guaranteeing the database uniqueness constraint is never violated.
    """
    base = slugify(value) or slugify(fallback) or "item"
    base = base[:_MAX_SLUG_LENGTH].strip("-") or "item"

    candidate = base
    suffix = 2

    while True:
        statement = select(model.id).where(model.slug == candidate)

        if exclude_id is not None:
            statement = statement.where(model.id != exclude_id)

        if db.scalar(statement) is None:
            return candidate

        candidate = f"{base}-{suffix}"
        suffix += 1
