from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class CheckInRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    qr_token: str = Field(min_length=10, max_length=4096)


class ManualCheckInRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ticket_id: int = Field(gt=0)


class VerifyTicketResult(BaseModel):
    valid: bool
    ticket_id: int
    ticket_number: str
    event_id: int
    registration_id: int
    registration_status: str
    ticket_status: str
    already_checked_in: bool


class CheckInResult(BaseModel):
    message: str
    ticket_id: int
    ticket_number: str
    event_id: int
    checked_in_at: datetime
    checked_in_by: int
    method: str


class AttendanceRecord(BaseModel):
    ticket_id: int
    ticket_number: str
    registration_id: int
    registration_number: str
    checked_in_at: datetime
    checked_in_by: int
    method: str
    ticket_status: str


class TicketTypeAttendance(BaseModel):
    ticket_type_id: int | None
    issued: int
    checked_in: int


class AttendanceSummary(BaseModel):
    event_id: int
    total_confirmed_registrations: int
    total_issued_tickets: int
    total_checked_in: int
    remaining_eligible_tickets: int
    attendance_percentage: float
    cancelled_tickets: int
    no_show_count: int
    by_ticket_type: list[TicketTypeAttendance]


class TicketQRResponse(BaseModel):
    ticket_id: int
    event_id: int
    ticket_number: str
    qr_token: str
