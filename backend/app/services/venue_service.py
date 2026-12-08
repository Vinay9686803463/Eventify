from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.event import Event
from app.models.venue import Venue
from app.schemas.venue import VenueCreate, VenueUpdate
from app.services.common import commit, conflict, not_found


def _ensure_unique_name(
    db: Session,
    name: str,
    *,
    exclude_id: int | None = None,
) -> None:
    statement = select(Venue.id).where(func.lower(Venue.name) == name.lower())

    if exclude_id is not None:
        statement = statement.where(Venue.id != exclude_id)

    if db.scalar(statement) is not None:
        raise conflict("A venue with this name already exists")


def list_venues(
    db: Session,
    *,
    include_inactive: bool = False,
) -> list[Venue]:
    statement = select(Venue).order_by(Venue.name.asc())

    if not include_inactive:
        statement = statement.where(Venue.is_active.is_(True))

    return list(db.scalars(statement))


def get_venue(db: Session, venue_id: int) -> Venue:
    venue = db.get(Venue, venue_id)

    if venue is None:
        raise not_found("Venue")

    return venue


def create_venue(db: Session, data: VenueCreate) -> Venue:
    _ensure_unique_name(db, data.name)

    venue = Venue(
        name=data.name,
        address=data.address,
        city=data.city,
        state=data.state,
        country=data.country,
        postal_code=data.postal_code,
        capacity=data.capacity,
        description=data.description,
        is_active=data.is_active,
    )

    db.add(venue)
    commit(db, conflict_message="A venue with this name already exists")
    db.refresh(venue)

    return venue


def update_venue(
    db: Session,
    venue_id: int,
    data: VenueUpdate,
) -> Venue:
    venue = get_venue(db, venue_id)
    changes = data.model_dump(exclude_unset=True)

    name = changes.get("name")

    if name is not None:
        _ensure_unique_name(db, name, exclude_id=venue.id)
        venue.name = name

    if "capacity" in changes:
        capacity = changes["capacity"]
        assert capacity is not None
        largest_event = db.scalar(
            select(func.max(Event.capacity)).where(Event.venue_id == venue.id)
        )

        if largest_event is not None and capacity < largest_event:
            raise conflict(
                "Venue capacity cannot be less than the capacity of its events"
            )

        venue.capacity = capacity

    for field in (
        "address",
        "city",
        "state",
        "country",
        "postal_code",
        "description",
    ):
        if field in changes:
            setattr(venue, field, changes[field])

    if changes.get("is_active") is not None:
        venue.is_active = changes["is_active"]

    commit(db, conflict_message="Could not update the venue")
    db.refresh(venue)

    return venue


def delete_venue(db: Session, venue_id: int) -> None:
    venue = get_venue(db, venue_id)

    referenced = db.scalar(select(Event.id).where(Event.venue_id == venue.id).limit(1))

    if referenced is not None:
        # Preserve event history: deactivate instead of deleting.
        venue.is_active = False
        commit(db, conflict_message="Could not deactivate the venue")
        return

    db.delete(venue)
    commit(db, conflict_message="Could not delete the venue")


__all__ = [
    "create_venue",
    "delete_venue",
    "get_venue",
    "list_venues",
    "update_venue",
]
