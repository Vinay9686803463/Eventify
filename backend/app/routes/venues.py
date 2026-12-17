from fastapi import APIRouter, Depends, status

from app.core.api_responses import (
    CONFLICT,
    FORBIDDEN,
    NOT_FOUND,
    RATE_LIMITED,
    UNAUTHORIZED,
    VALIDATION,
    merge,
)
from app.core.dependencies import AdminUser, DatabaseSession, OptionalUser
from app.core.rate_limit import rate_limit_api
from app.models.user import UserRole
from app.schemas.venue import VenueCreate, VenueResponse, VenueUpdate
from app.services import venue_service
from app.services.common import forbidden, not_found

router = APIRouter(prefix="/venues", tags=["Venues"])


def _is_admin(user) -> bool:
    return user is not None and user.role == UserRole.ADMIN.value


@router.get(
    "",
    response_model=list[VenueResponse],
    summary="List venues",
    description="Public callers only see active venues.",
)
def list_venues(
    db: DatabaseSession,
    user: OptionalUser,
    include_inactive: bool = False,
):
    if include_inactive and not _is_admin(user):
        raise forbidden("Only administrators can list inactive venues")

    return venue_service.list_venues(
        db,
        include_inactive=include_inactive,
    )


@router.get(
    "/{venue_id}",
    response_model=VenueResponse,
    summary="Get a venue",
    responses=merge(NOT_FOUND),
)
def get_venue(
    venue_id: int,
    db: DatabaseSession,
    user: OptionalUser,
):
    venue = venue_service.get_venue(db, venue_id)

    if not venue.is_active and not _is_admin(user):
        raise not_found("Venue")

    return venue


@router.post(
    "",
    response_model=VenueResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a venue",
    dependencies=[Depends(rate_limit_api)],
    description="Administrators manage the venue catalogue.",
    responses=merge(
        UNAUTHORIZED,
        FORBIDDEN,
        CONFLICT,
        VALIDATION,
        RATE_LIMITED,
    ),
)
def create_venue(
    data: VenueCreate,
    db: DatabaseSession,
    user: AdminUser,
):
    return venue_service.create_venue(db, data)


@router.patch(
    "/{venue_id}",
    response_model=VenueResponse,
    summary="Update a venue",
    dependencies=[Depends(rate_limit_api)],
    responses=merge(
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        VALIDATION,
        RATE_LIMITED,
    ),
)
def update_venue(
    venue_id: int,
    data: VenueUpdate,
    db: DatabaseSession,
    user: AdminUser,
):
    return venue_service.update_venue(db, venue_id, data)


@router.delete(
    "/{venue_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete or deactivate a venue",
    dependencies=[Depends(rate_limit_api)],
    description=(
        "Unused venues are deleted. Venues referenced by events are "
        "deactivated so historical events keep their venue."
    ),
    responses=merge(
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        RATE_LIMITED,
    ),
)
def delete_venue(
    venue_id: int,
    db: DatabaseSession,
    user: AdminUser,
):
    venue_service.delete_venue(db, venue_id)
