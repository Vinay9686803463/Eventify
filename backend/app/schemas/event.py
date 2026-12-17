from __future__ import annotations

import re
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from urllib.parse import urlsplit

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from app.models.event import EventStatus, EventType
from app.schemas.category import CategoryResponse
from app.schemas.venue import VenueResponse
from app.utils.slug import slugify

_CURRENCY_PATTERN = re.compile(r"^[A-Z]{3}$")


class EventSortField(StrEnum):
    START_DATETIME = "start_datetime"
    TICKET_PRICE = "ticket_price"
    TITLE = "title"
    CREATED_AT = "created_at"


class SortOrder(StrEnum):
    ASC = "asc"
    DESC = "desc"


class EventFilters(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    category_id: int | None = Field(default=None, gt=0)
    category: str | None = Field(default=None, max_length=140)
    city: str | None = Field(default=None, max_length=100)
    event_type: EventType | None = None
    date_from: date | None = None
    date_to: date | None = None
    min_price: Decimal | None = Field(default=None, ge=0)
    max_price: Decimal | None = Field(default=None, ge=0)
    q: str | None = Field(default=None, max_length=100)
    status: EventStatus | None = None
    sort_by: EventSortField = EventSortField.START_DATETIME
    sort_order: SortOrder = SortOrder.ASC

    @model_validator(mode="after")
    def validate_ranges(self) -> EventFilters:
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("date_from cannot be after date_to")

        if (
            self.min_price is not None
            and self.max_price is not None
            and self.min_price > self.max_price
        ):
            raise ValueError("min_price cannot be greater than max_price")

        return self


def _web_url(value: str) -> str:
    parsed = urlsplit(value)
    if (
        parsed.scheme not in {"https", "http"}
        or not parsed.hostname
        or parsed.username is not None
        or parsed.port == 0
        or "\\" in value
        or any(ch.isspace() or not ch.isprintable() for ch in value)
    ):
        raise ValueError("Use an absolute HTTP(S) URL without credentials")
    return value


def _validate_image_url(value: str | None) -> str | None:
    """Allow only absolute http(s) URLs or root-relative app asset paths."""
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if "\\" in cleaned or any(ch.isspace() or not ch.isprintable() for ch in cleaned):
        raise ValueError("Image URL must not contain whitespace")
    if cleaned.startswith("/") and not cleaned.startswith("//"):
        return cleaned
    return _web_url(cleaned)


class EventCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=3, max_length=200)
    slug: str | None = Field(default=None, max_length=220)
    description: str | None = Field(default=None, max_length=10_000)
    short_description: str | None = Field(default=None, max_length=300)
    event_type: EventType = EventType.PHYSICAL
    online_meeting_url: str | None = Field(default=None, max_length=500)
    banner_url: str | None = Field(default=None, max_length=500)
    start_datetime: AwareDatetime
    end_datetime: AwareDatetime
    registration_start: AwareDatetime | None = None
    registration_end: AwareDatetime | None = None
    capacity: int = Field(gt=0, le=1_000_000)
    ticket_price: Decimal = Field(
        default=Decimal("0.00"),
        ge=0,
        max_digits=10,
        decimal_places=2,
    )
    currency: str = Field(default="INR", min_length=3, max_length=3)
    category_id: int = Field(gt=0)
    venue_id: int | None = Field(default=None, gt=0)

    @field_validator("currency")
    @classmethod
    def normalise_currency(cls, value: str) -> str:
        value = value.upper()

        if not _CURRENCY_PATTERN.fullmatch(value):
            raise ValueError("Currency must be a three-letter ISO code")

        return value

    @field_validator("online_meeting_url")
    @classmethod
    def validate_meeting_url(cls, value: str | None) -> str | None:
        return _web_url(value) if value else None

    @field_validator("banner_url")
    @classmethod
    def validate_banner_url(cls, value: str | None) -> str | None:
        return _validate_image_url(value)

    @field_validator("slug")
    @classmethod
    def normalise_slug(cls, value: str | None) -> str | None:
        if value is None:
            return None

        slug = slugify(value)

        if not slug:
            raise ValueError("Slug must contain at least one letter or digit")

        return slug

    @model_validator(mode="after")
    def validate_event(self) -> EventCreate:
        if self.end_datetime <= self.start_datetime:
            raise ValueError("end_datetime must be after start_datetime")

        if (
            self.registration_start is not None
            and self.registration_end is not None
            and self.registration_end <= self.registration_start
        ):
            raise ValueError("registration_end must be after registration_start")

        if (
            self.registration_end is not None
            and self.registration_end > self.start_datetime
        ):
            raise ValueError("registration_end must not be after start_datetime")

        if self.event_type == EventType.PHYSICAL:
            self.online_meeting_url = None
        elif not self.online_meeting_url:
            raise ValueError(
                "online_meeting_url is required for online and hybrid events"
            )

        return self


class EventUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str | None = Field(default=None, min_length=3, max_length=200)
    slug: str | None = Field(default=None, max_length=220)
    description: str | None = Field(default=None, max_length=10_000)
    short_description: str | None = Field(default=None, max_length=300)
    event_type: EventType | None = None
    online_meeting_url: str | None = Field(default=None, max_length=500)
    banner_url: str | None = Field(default=None, max_length=500)
    start_datetime: AwareDatetime | None = None
    end_datetime: AwareDatetime | None = None
    registration_start: AwareDatetime | None = None
    registration_end: AwareDatetime | None = None
    capacity: int | None = Field(default=None, gt=0, le=1_000_000)
    ticket_price: Decimal | None = Field(
        default=None,
        ge=0,
        max_digits=10,
        decimal_places=2,
    )
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    category_id: int | None = Field(default=None, gt=0)
    venue_id: int | None = Field(default=None, gt=0)
    is_featured: bool | None = None

    @field_validator("online_meeting_url")
    @classmethod
    def validate_meeting_url(cls, value: str | None) -> str | None:
        return _web_url(value) if value else None

    @field_validator("banner_url")
    @classmethod
    def validate_banner_url(cls, value: str | None) -> str | None:
        return _validate_image_url(value)

    @field_validator("currency")
    @classmethod
    def normalise_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.upper()

        if not _CURRENCY_PATTERN.fullmatch(value):
            raise ValueError("Currency must be a three-letter ISO code")

        return value

    @field_validator("slug")
    @classmethod
    def normalise_slug(cls, value: str | None) -> str | None:
        if value is None:
            return None

        slug = slugify(value)

        if not slug:
            raise ValueError("Slug must contain at least one letter or digit")

        return slug

    @model_validator(mode="after")
    def validate_update(self) -> EventUpdate:
        for field in (
            "title",
            "start_datetime",
            "end_datetime",
            "capacity",
            "ticket_price",
            "currency",
            "category_id",
            "event_type",
        ):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")

        if (
            self.start_datetime is not None
            and self.end_datetime is not None
            and self.end_datetime <= self.start_datetime
        ):
            raise ValueError("end_datetime must be after start_datetime")

        if (
            self.registration_start is not None
            and self.registration_end is not None
            and self.registration_end <= self.registration_start
        ):
            raise ValueError("registration_end must be after registration_start")

        return self


class EventStatusChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: EventStatus


class OrganizerSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str


class EventSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    slug: str
    short_description: str | None
    banner_url: str | None
    event_type: EventType
    status: EventStatus
    start_datetime: datetime
    end_datetime: datetime
    capacity: int
    available_seats: int
    ticket_price: Decimal
    currency: str
    is_free: bool
    is_featured: bool
    category: CategoryResponse | None
    venue: VenueResponse | None
    organizer: OrganizerSummary
    created_at: datetime


class ManagedEventSummary(EventSummary):
    """Organizer and admin metrics; excluded from public event responses."""

    registration_count: int = 0
    confirmed_revenue: Decimal = Decimal("0.00")


class EventDetail(EventSummary):
    description: str | None
    online_meeting_url: str | None
    registration_start: datetime | None
    registration_end: datetime | None
    updated_at: datetime
