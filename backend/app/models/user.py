import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    String,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UserRole(StrEnum):
    """Roles supported by the Eventify portals."""

    CUSTOMER = "customer"
    ORGANIZER = "organizer"
    ADMIN = "admin"


ROLE_VALUES = tuple(role.value for role in UserRole)
ROLE_CHECK_SQL = "role IN ('customer', 'organizer', 'admin')"
EMAIL_NORMALIZATION_SQL = "email = lower(trim(email))"


class User(Base):
    __tablename__ = "users"

    __table_args__ = (
        CheckConstraint(ROLE_CHECK_SQL, name="ck_users_role_valid"),
        CheckConstraint(
            EMAIL_NORMALIZATION_SQL,
            name="ck_users_email_normalized",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    full_name: Mapped[str] = mapped_column(String(150))

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
    )

    password_hash: Mapped[str] = mapped_column(String(255))

    role: Mapped[str] = mapped_column(
        String(30),
        default=UserRole.CUSTOMER.value,
        server_default=UserRole.CUSTOMER.value,
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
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

    def __repr__(self) -> str:  # pragma: no cover - debugging helper
        return f"<User id={self.id!r} email={self.email!r} role={self.role!r}>"
