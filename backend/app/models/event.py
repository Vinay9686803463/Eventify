from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, synonym

from app.db.base import Base


class EventType(StrEnum):
    PHYSICAL = "physical"
    ONLINE = "online"
    HYBRID = "hybrid"


class EventStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    CANCELLED = "cancelled"
    COMPLETED = "completed"


EVENT_TYPE_VALUES = tuple(item.value for item in EventType)
EVENT_STATUS_VALUES = tuple(item.value for item in EventStatus)


class Event(Base):
    __tablename__ = "events"

    __table_args__ = (
        CheckConstraint("capacity > 0", name="ck_events_capacity_positive"),
        CheckConstraint("end_time > start_time", name="ck_events_time_order"),
        CheckConstraint(
            "available_seats >= 0",
            name="ck_events_available_seats_non_negative",
        ),
        CheckConstraint(
            "available_seats <= capacity",
            name="ck_events_available_seats_le_capacity",
        ),
        CheckConstraint(
            "registration_close_at IS NULL "
            "OR registration_open_at IS NULL "
            "OR registration_close_at > registration_open_at",
            name="ck_events_registration_order",
        ),
        CheckConstraint(
            "registration_close_at IS NULL OR registration_close_at <= start_time",
            name="ck_events_registration_before_start",
        ),
        CheckConstraint(
            "base_price >= 0",
            name="ck_events_ticket_price_non_negative",
        ),
        CheckConstraint(
            "event_type IN ('physical', 'online', 'hybrid')",
            name="ck_events_event_type_valid",
        ),
        CheckConstraint(
            "status IN ('draft', 'published', 'cancelled', 'completed')",
            name="ck_events_status_valid",
        ),
        CheckConstraint(
            "event_type = 'physical' OR online_meeting_url IS NOT NULL",
            name="ck_events_online_url_required",
        ),
        Index("ix_events_status_start", "status", "start_time"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    organizer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
    )

    category_id: Mapped[int] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )

    venue_id: Mapped[int | None] = mapped_column(
        ForeignKey("venues.id", ondelete="RESTRICT"),
        index=True,
        nullable=True,
    )

    title: Mapped[str] = mapped_column(String(200), index=True)

    slug: Mapped[str] = mapped_column(String(220), unique=True, index=True)

    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    short_description: Mapped[str | None] = mapped_column(String(300))

    event_type: Mapped[str] = mapped_column(
        String(20),
        default=EventType.PHYSICAL.value,
        server_default=EventType.PHYSICAL.value,
    )

    online_meeting_url: Mapped[str | None] = mapped_column(String(500))

    banner_url: Mapped[str | None] = mapped_column(String(500))

    status: Mapped[str] = mapped_column(
        String(30),
        default=EventStatus.DRAFT.value,
        server_default=EventStatus.DRAFT.value,
        index=True,
    )

    start_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        index=True,
    )

    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    registration_open_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    registration_close_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    capacity: Mapped[int] = mapped_column(Integer)

    available_seats: Mapped[int] = mapped_column(Integer)

    is_free: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
    )

    base_price: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("0.00"),
        server_default="0",
    )

    currency: Mapped[str] = mapped_column(
        String(3),
        default="INR",
        server_default="INR",
    )

    is_featured: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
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

    # Public API aliases required by the event-management contract. They map
    # onto the columns used by the registration/ticketing layer so both
    # features share one physical schema.
    start_datetime = synonym("start_time")
    end_datetime = synonym("end_time")
    registration_start = synonym("registration_open_at")
    registration_end = synonym("registration_close_at")
    ticket_price = synonym("base_price")

    organizer = relationship("User", back_populates="organized_events")
    category = relationship("Category", back_populates="events")
    venue = relationship("Venue", back_populates="events")
    ticket_types = relationship(
        "TicketType",
        back_populates="event",
        cascade="all, delete-orphan",
    )
    registrations = relationship(
        "Registration",
        back_populates="event",
        cascade="all, delete-orphan",
    )
    waitlist_entries = relationship(
        "WaitlistEntry",
        back_populates="event",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging helper
        return f"<Event id={self.id!r} slug={self.slug!r} status={self.status!r}>"
