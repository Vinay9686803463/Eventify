from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.dependencies import DatabaseSession, require_roles
from app.models.user import User, UserRole
from app.schemas.registration import RegistrationWithTicketsResponse, TicketResponse
from app.services import event_service, registration_service

router = APIRouter(prefix="/organizer", tags=["Organizer"])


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
