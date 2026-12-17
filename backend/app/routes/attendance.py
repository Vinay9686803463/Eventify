from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse

from app.core.api_responses import (
    BAD_REQUEST,
    CONFLICT,
    FORBIDDEN,
    NOT_FOUND,
    RATE_LIMITED,
    UNAUTHORIZED,
    merge,
)
from app.core.dependencies import DatabaseSession, require_roles
from app.core.rate_limit import rate_limit_api
from app.models.user import User, UserRole
from app.schemas.attendance import (
    AttendanceRecord,
    AttendanceSummary,
    CheckInRequest,
    CheckInResult,
    ManualCheckInRequest,
    VerifyTicketResult,
)
from app.services import attendance_service

router = APIRouter(prefix="/events/{event_id}", tags=["Attendance"])


@router.post(
    "/tickets/verify",
    response_model=VerifyTicketResult,
    summary="Verify a ticket QR for an event",
    responses=merge(
        BAD_REQUEST, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, RATE_LIMITED
    ),
    dependencies=[Depends(rate_limit_api)],
)
def verify_ticket(
    event_id: int,
    data: CheckInRequest,
    db: DatabaseSession,
    user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER))],
):
    return attendance_service.verify_ticket_qr(
        db, event_id=event_id, token=data.qr_token, actor=user
    )


@router.post(
    "/check-in",
    response_model=CheckInResult,
    summary="Check in a ticket by QR token",
    responses=merge(
        BAD_REQUEST, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, RATE_LIMITED
    ),
    dependencies=[Depends(rate_limit_api)],
)
def check_in(
    event_id: int,
    data: CheckInRequest,
    db: DatabaseSession,
    user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER))],
):
    return attendance_service.check_in_ticket(
        db, event_id=event_id, token=data.qr_token, actor=user, method="qr"
    )


@router.post(
    "/check-in/manual",
    response_model=CheckInResult,
    summary="Manually check in a ticket",
    responses=merge(
        BAD_REQUEST, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, RATE_LIMITED
    ),
    dependencies=[Depends(rate_limit_api)],
)
def manual_check_in(
    event_id: int,
    data: ManualCheckInRequest,
    db: DatabaseSession,
    user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER))],
):
    return attendance_service.manual_check_in(
        db, event_id=event_id, ticket_id=data.ticket_id, actor=user
    )


@router.get(
    "/attendance",
    response_model=list[AttendanceRecord],
    summary="List event attendance records",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND),
)
def list_attendance(
    event_id: int,
    db: DatabaseSession,
    user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER))],
):
    return attendance_service.list_attendance(db, event_id=event_id, actor=user)


@router.get(
    "/attendance/summary",
    response_model=AttendanceSummary,
    summary="Get attendance summary",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND),
)
def attendance_summary(
    event_id: int,
    db: DatabaseSession,
    user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER))],
):
    return attendance_service.attendance_summary(db, event_id=event_id, actor=user)


@router.get(
    "/attendance/export",
    summary="Export attendance as CSV",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND),
)
def export_attendance(
    event_id: int,
    db: DatabaseSession,
    user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER))],
):
    csv_text = attendance_service.export_attendance_csv(
        db, event_id=event_id, actor=user
    )
    return PlainTextResponse(
        csv_text,
        media_type="text/csv",
        headers={
            "Content-Disposition": (
                f'attachment; filename="event-{event_id}-attendance.csv"'
            )
        },
    )
