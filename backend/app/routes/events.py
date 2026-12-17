from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.api_responses import (
    BAD_REQUEST,
    CONFLICT,
    FORBIDDEN,
    NOT_FOUND,
    RATE_LIMITED,
    UNAUTHORIZED,
    VALIDATION,
    merge,
)
from app.core.dependencies import (
    AdminUser,
    CurrentUser,
    DatabaseSession,
    OptionalUser,
    OrganizerUser,
)
from app.core.rate_limit import rate_limit_api
from app.schemas.event import (
    EventCreate,
    EventDetail,
    EventFilters,
    EventStatusChange,
    EventSummary,
    EventUpdate,
    ManagedEventSummary,
)
from app.schemas.pagination import Page, PaginationParams
from app.schemas.registration import (
    AvailabilityResponse,
    MessageResponse,
    RegistrationCreate,
    RegistrationWithTicketsResponse,
    TicketTypeCreate,
    TicketTypeResponse,
    TicketTypeUpdate,
    WaitlistResponse,
)
from app.services import event_service, registration_service
from app.services.common import forbidden

router = APIRouter(tags=["Events"])

PaginationQuery = Annotated[PaginationParams, Query()]
FiltersQuery = Annotated[EventFilters, Query()]

_EVENT_DETAIL_ERRORS = merge(
    BAD_REQUEST,
    UNAUTHORIZED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    VALIDATION,
)


def _detail_for_user(event, user) -> EventDetail:
    payload = EventDetail.model_validate(event)

    if not event_service.can_manage_event(user, event):
        # Never expose private meeting links to the public or attendees.
        payload.online_meeting_url = None

    return payload


@router.get(
    "/events",
    response_model=Page[EventSummary],
    summary="List published events",
    description=(
        "Public event discovery. Only active, published events are visible "
        "to unauthenticated users, attendees and organizers. Administrators "
        "may filter by status and see unpublished events."
    ),
    responses=merge(VALIDATION),
)
def list_events(
    db: DatabaseSession,
    pagination: PaginationQuery,
    filters: FiltersQuery,
    user: OptionalUser,
):
    return event_service.list_events(
        db,
        pagination=pagination,
        filters=filters,
        user=user,
    )


@router.get(
    "/organizer/events",
    response_model=Page[ManagedEventSummary],
    summary="List the organizer's events",
    description=(
        "Organizers see their own draft, published, cancelled and completed "
        "events. Administrators see every event."
    ),
    responses=merge(UNAUTHORIZED, FORBIDDEN, VALIDATION),
)
def list_organizer_events(
    db: DatabaseSession,
    pagination: PaginationQuery,
    filters: FiltersQuery,
    user: OrganizerUser,
):
    return event_service.list_organizer_events(
        db,
        user=user,
        pagination=pagination,
        filters=filters,
    )


@router.get(
    "/events/{event_id}",
    response_model=EventDetail,
    summary="Get event details",
    description=(
        "Published events are public. Drafts, cancelled and completed events "
        "are only visible to their organizer and administrators. Private "
        "online meeting URLs are hidden from everyone else."
    ),
    responses=merge(NOT_FOUND, VALIDATION),
)
def get_event(
    event_id: int,
    db: DatabaseSession,
    user: OptionalUser,
):
    event = event_service.get_event(db, event_id, user=user)

    return _detail_for_user(event, user)


@router.post(
    "/events",
    response_model=EventDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Create an event",
    dependencies=[Depends(rate_limit_api)],
    description=(
        "Organizers create draft events owned by themselves. Organizer "
        "ownership, featured status and publication state are assigned by the "
        "server and cannot be injected by clients."
    ),
    responses=merge(
        BAD_REQUEST,
        UNAUTHORIZED,
        FORBIDDEN,
        CONFLICT,
        VALIDATION,
        RATE_LIMITED,
    ),
)
def create_event(
    data: EventCreate,
    db: DatabaseSession,
    user: OrganizerUser,
):
    return _detail_for_user(
        event_service.create_event(db, user=user, data=data),
        user,
    )


@router.patch(
    "/events/{event_id}",
    response_model=EventDetail,
    summary="Update an event",
    description=(
        "Organizers may update only their own events. Administrators may "
        "update any event and are the only role allowed to change "
        "``is_featured``."
    ),
    responses=merge(_EVENT_DETAIL_ERRORS, RATE_LIMITED),
    dependencies=[Depends(rate_limit_api)],
)
def update_event(
    event_id: int,
    data: EventUpdate,
    db: DatabaseSession,
    user: OrganizerUser,
):
    return _detail_for_user(
        event_service.update_event(
            db,
            event_id=event_id,
            user=user,
            data=data,
        ),
        user,
    )


@router.delete(
    "/events/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete or cancel an event",
    description=(
        "Draft and cancelled events are deleted. Published events are "
        "cancelled instead so the public record is preserved. Completed "
        "events cannot be deleted."
    ),
    responses=merge(
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        RATE_LIMITED,
    ),
    dependencies=[Depends(rate_limit_api)],
)
def delete_event(
    event_id: int,
    db: DatabaseSession,
    user: OrganizerUser,
):
    event_service.delete_event(db, event_id=event_id, user=user)


@router.post(
    "/events/{event_id}/publish",
    response_model=EventDetail,
    summary="Publish an event",
    responses=merge(
        BAD_REQUEST,
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        RATE_LIMITED,
    ),
    dependencies=[Depends(rate_limit_api)],
)
def publish_event(
    event_id: int,
    db: DatabaseSession,
    user: OrganizerUser,
):
    return _detail_for_user(
        event_service.publish_event(db, event_id=event_id, user=user),
        user,
    )


@router.post(
    "/events/{event_id}/cancel",
    response_model=EventDetail,
    summary="Cancel an event",
    responses=merge(
        BAD_REQUEST,
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        RATE_LIMITED,
    ),
    dependencies=[Depends(rate_limit_api)],
)
def cancel_event(
    event_id: int,
    db: DatabaseSession,
    user: OrganizerUser,
):
    return _detail_for_user(
        event_service.cancel_event(db, event_id=event_id, user=user),
        user,
    )


@router.patch(
    "/events/{event_id}/status",
    response_model=EventDetail,
    summary="Moderate an event status",
    dependencies=[Depends(rate_limit_api)],
    description="Administrators may set any valid event status.",
    responses=merge(
        BAD_REQUEST,
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        VALIDATION,
        RATE_LIMITED,
    ),
)
def change_event_status(
    event_id: int,
    data: EventStatusChange,
    db: DatabaseSession,
    user: AdminUser,
):
    return _detail_for_user(
        event_service.change_event_status(
            db,
            event_id=event_id,
            user=user,
            data=data,
        ),
        user,
    )


# Registration and ticketing endpoints. These complement the event
# management API above and keep their original paths.
@router.get(
    "/events/{event_id}/availability",
    response_model=AvailabilityResponse,
    summary="Get registration availability",
    responses=merge(NOT_FOUND),
)
def event_availability(event_id: int, db: DatabaseSession, user: OptionalUser):
    return registration_service.get_event_availability(db, event_id, user=user)


@router.get(
    "/events/{event_id}/ticket-types",
    response_model=list[TicketTypeResponse],
    summary="List ticket types",
    description=(
        "Only the owning organizer or an administrator can include "
        "inactive or scheduled ticket types."
    ),
    responses=merge(FORBIDDEN, NOT_FOUND),
)
def list_ticket_types(
    event_id: int,
    db: DatabaseSession,
    user: OptionalUser,
    include_inactive: bool = Query(False),
):
    event = event_service.get_event(db, event_id, user=user)
    if include_inactive and not event_service.can_manage_event(user, event):
        raise forbidden("Only event managers can list inactive ticket types")
    return registration_service.list_event_ticket_types(
        db,
        event_id,
        include_inactive=include_inactive,
    )


@router.post(
    "/events/{event_id}/ticket-types",
    response_model=TicketTypeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a ticket type",
    responses=merge(
        BAD_REQUEST,
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        VALIDATION,
    ),
    dependencies=[Depends(rate_limit_api)],
)
def create_ticket_type(
    event_id: int,
    data: TicketTypeCreate,
    db: DatabaseSession,
    user: OrganizerUser,
):
    event = event_service.get_event_for_management(db, event_id, for_update=True)
    return registration_service.create_ticket_type(
        db,
        event=event,
        actor=user,
        data=data,
    )


@router.patch(
    "/events/{event_id}/ticket-types/{ticket_type_id}",
    response_model=TicketTypeResponse,
    summary="Update a ticket type",
    responses=merge(
        BAD_REQUEST,
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        VALIDATION,
    ),
    dependencies=[Depends(rate_limit_api)],
)
def update_ticket_type(
    event_id: int,
    ticket_type_id: int,
    data: TicketTypeUpdate,
    db: DatabaseSession,
    user: OrganizerUser,
):
    event = event_service.get_event_for_management(db, event_id, for_update=True)
    ticket_type = registration_service._ticket_type_or_404(
        db,
        event_id,
        ticket_type_id,
    )
    return registration_service.update_ticket_type(
        db,
        event=event,
        ticket_type=ticket_type,
        actor=user,
        data=data,
    )


@router.post(
    "/events/{event_id}/register",
    response_model=RegistrationWithTicketsResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register for an event",
    responses=merge(
        UNAUTHORIZED,
        NOT_FOUND,
        CONFLICT,
        VALIDATION,
        RATE_LIMITED,
    ),
    dependencies=[Depends(rate_limit_api)],
)
def register_for_event(
    event_id: int,
    data: RegistrationCreate,
    db: DatabaseSession,
    user: CurrentUser,
):
    return registration_service.register_for_event(
        db,
        event_id=event_id,
        user=user,
        data=data,
    )


@router.post(
    "/events/{event_id}/waitlist",
    response_model=WaitlistResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Join an event waitlist",
    responses=merge(
        UNAUTHORIZED,
        NOT_FOUND,
        CONFLICT,
        VALIDATION,
    ),
    dependencies=[Depends(rate_limit_api)],
)
def join_waitlist(
    event_id: int,
    db: DatabaseSession,
    user: CurrentUser,
):
    return registration_service.join_waitlist(
        db,
        event_id=event_id,
        user=user,
    )


@router.delete(
    "/events/{event_id}/waitlist",
    response_model=MessageResponse,
    summary="Leave an event waitlist",
    responses=merge(UNAUTHORIZED, NOT_FOUND),
    dependencies=[Depends(rate_limit_api)],
)
def leave_waitlist(
    event_id: int,
    db: DatabaseSession,
    user: CurrentUser,
):
    registration_service.leave_waitlist(db, event_id=event_id, user=user)
    return {"message": "Removed from waitlist"}
