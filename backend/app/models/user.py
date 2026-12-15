from datetime import datetime
from enum import StrEnum

from sqlalchemy import Boolean, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class UserRole(StrEnum):
    """Roles supported by the Eventify portals.

    The values intentionally match the live ``users`` table defaults so the
    application stays compatible with the existing database schema.
    """

    ATTENDEE = "attendee"
    ORGANIZER = "organizer"
    ADMIN = "admin"


ROLE_VALUES = tuple(role.value for role in UserRole)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)

    full_name: Mapped[str] = mapped_column(String(150))

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
    )

    password_hash: Mapped[str] = mapped_column(String(255))

    role: Mapped[str] = mapped_column(
        String(30),
        default=UserRole.ATTENDEE.value,
        server_default=UserRole.ATTENDEE.value,
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
    )

    # Optional email verification (additive; existing users default to
    # unverified and are never locked out). Added by migration
    # f1a2b3c4d5e6 — apply before running code that selects these columns
    # against a database that predates it.
    email_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
    )
    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    organized_events = relationship("Event", back_populates="organizer")
    registrations = relationship("Registration", back_populates="user")
    waitlist_entries = relationship("WaitlistEntry", back_populates="user")

    def __repr__(self) -> str:  # pragma: no cover - debugging helper
        return f"<User id={self.id!r} email={self.email!r} role={self.role!r}>"
