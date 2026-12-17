from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse

from app.core.dependencies import DatabaseSession, require_roles
from app.models.user import User, UserRole
from app.schemas.registration import (
    RegistrationWithTicketsResponse,
    TicketResponse,
    WaitlistResponse,
)
from app.services import event_service, registration_service

router = APIRouter(prefix="/organizer", tags=["Organizer"])


@router.get("/events/{event_id}/waitlist", response_model=list[WaitlistResponse])
def event_waitlist(
    event_id: int,
    db: DatabaseSession,
    user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER))],
):
    event = event_service.get_event_for_management(db, event_id)
    return registration_service.list_event_waitlist(db, event=event, actor=user)


@router.get(
    "/events/{event_id}/registrations",
    response_model=list[RegistrationWithTicketsResponse],
    summary="List an event's registrations",
)
def organizer_event_registrations(
    event_id: int,
    db: DatabaseSession,
    user: Annotated[
        User,
        Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    ],
):
    event = event_service.get_event_for_management(db, event_id)
    return registration_service.list_event_registrations(
        db,
        event=event,
        actor=user,
    )


@router.get(
    "/events/{event_id}/tickets",
    response_model=list[TicketResponse],
    summary="List an event's tickets",
)
def organizer_event_tickets(
    event_id: int,
    db: DatabaseSession,
    user: Annotated[
        User,
        Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    ],
):
    event = event_service.get_event_for_management(db, event_id)
    return registration_service.list_event_tickets(
        db,
        event=event,
        actor=user,
    )


@router.get(
    "/events/{event_id}/registrations/export",
    summary="Export event registrations as CSV",
    description="Organizer (event owner) or administrator only.",
)
def organizer_registrations_export(
    event_id: int,
    db: DatabaseSession,
    user: Annotated[
        User,
        Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    ],
):
    import csv
    import io

    event = event_service.get_event_for_management(db, event_id)
    rows = registration_service.list_event_registrations(db, event=event, actor=user)
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(
        [
            "registration_number",
            "user_id",
            "ticket_type_id",
            "quantity",
            "total_amount",
            "status",
            "registered_at",
        ]
    )
    for reg in rows:
        writer.writerow(
            [
                reg.registration_number,
                reg.user_id,
                reg.ticket_type_id or "",
                reg.quantity,
                str(reg.total_amount),
                reg.status,
                reg.registered_at.isoformat() if reg.registered_at else "",
            ]
        )
    return PlainTextResponse(
        output.getvalue(),
        media_type="text/csv",
        headers={
            "Content-Disposition": (
                f'attachment; filename="registrations-event-{event_id}.csv"'
            )
        },
    )
