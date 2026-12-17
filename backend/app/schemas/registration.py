from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import AliasPath, AwareDatetime, BaseModel, ConfigDict, Field

from app.models.registration import RegistrationStatus
from app.models.ticket import TicketStatus
from app.models.waitlist import WaitlistStatus


class TicketTypeBase(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    price: Decimal = Field(
        default=Decimal("0.00"), ge=0, max_digits=10, decimal_places=2
    )
    quantity: int = Field(gt=0, le=100000)
    sales_start: AwareDatetime | None = None
    sales_end: AwareDatetime | None = None
    is_active: bool = True


class TicketTypeCreate(TicketTypeBase):
    pass


class TicketTypeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    price: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    quantity: int | None = Field(default=None, gt=0, le=100000)
    sales_start: AwareDatetime | None = None
    sales_end: AwareDatetime | None = None
    is_active: bool | None = None


class TicketTypeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    name: str
    description: str | None
    price: Decimal
    quantity: int
    remaining: int | None = None
    sales_start: datetime | None
    sales_end: datetime | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class RegistrationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ticket_type_id: int | None = Field(default=None, gt=0, strict=True)
    quantity: int = Field(default=1, ge=1, le=20, strict=True)


class DemoPaymentRequest(BaseModel):
    """Simulated (demo) payment outcome for a pending paid registration.

    No real payment data is collected or stored. The outcome drives the
    server-side state transition only: success confirms the booking and
    issues tickets; failed/cancelled cancels it and releases inventory.
    """

    model_config = ConfigDict(extra="forbid")

    outcome: Literal["success", "failed", "cancelled"]


class RegistrationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    ticket_type_id: int | None
    registration_number: str
    status: RegistrationStatus
    quantity: int
    total_amount: Decimal
    registered_at: datetime
    cancelled_at: datetime | None
    expires_at: datetime | None
    created_at: datetime
    updated_at: datetime


class RegistrationWithTicketsResponse(RegistrationResponse):
    tickets: list[TicketResponse] = []
    event_title: str | None = None
    event_status: str | None = None
    event_start_time: datetime | None = None
    event_end_time: datetime | None = None
    event_location: str | None = None


class TicketResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    registration_id: int
    ticket_type_id: int | None
    ticket_number: str
    status: TicketStatus
    issued_at: datetime
    checked_in_at: datetime | None
    created_at: datetime


class MyTicketResponse(TicketResponse):
    # The ticket list already loads these relationships, including older
    # bookings that are outside the dashboard's recent-activity window.
    event_title: str | None = Field(
        default=None, validation_alias=AliasPath("registration", "event", "title")
    )
    event_status: str | None = Field(
        default=None, validation_alias=AliasPath("registration", "event", "status")
    )


class AvailabilityResponse(BaseModel):
    event_id: int
    capacity: int
    available_seats: int
    is_registration_open: bool
    registration_open_at: datetime | None
    registration_close_at: datetime | None
    waitlist_enabled: bool
    on_waitlist: bool = False
    requires_ticket_type: bool


class WaitlistResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    status: WaitlistStatus
    joined_at: datetime
    notified_at: datetime | None


class MessageResponse(BaseModel):
    message: str


RegistrationWithTicketsResponse.model_rebuild()


class AdminPaymentRecord(BaseModel):
    """One paid registration as shown in the admin demo-payments view."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    registration_number: str
    status: RegistrationStatus
    quantity: int
    total_amount: Decimal
    registered_at: datetime
    event_id: int
    event_title: str | None = None
    user_id: int
    user_email: str | None = None


class AdminPaymentsPage(BaseModel):
    items: list[AdminPaymentRecord]
    total: int
    page: int
    page_size: int
    pages: int
    # Sum of total_amount for CONFIRMED records within the active filters.
    revenue_total: Decimal
