import logging
from datetime import UTC, datetime, time
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.category import Category
from app.models.event import Event, EventStatus, EventType
from app.models.registration import Registration, RegistrationStatus
from app.models.user import User, UserRole
from app.models.venue import Venue
from app.schemas.event import (
    EventCreate,
    EventFilters,
    EventStatusChange,
    EventUpdate,
    ManagedEventSummary,
    SortOrder,
)
from app.schemas.pagination import Page, PaginationParams
from app.services import email_service, registration_service
from app.services.common import (
    as_aware,
    commit,
    conflict,
    forbidden,
    invalid,
    not_found,
)
from app.utils.slug import unique_slug

logger = logging.getLogger(__name__)

_NON_NULLABLE_UPDATE_FIELDS = {
    "title",
    "start_datetime",
    "end_datetime",
    "capacity",
    "ticket_price",
    "currency",
    "category_id",
    "event_type",
}


def _event_statement():
    return select(Event).options(
        joinedload(Event.category),
        joinedload(Event.venue),
        joinedload(Event.organizer),
    )


def can_manage_event(user: User | None, event: Event) -> bool:
    if user is None:
        return False

    return user.role == UserRole.ADMIN.value or (
        user.role == UserRole.ORGANIZER.value and event.organizer_id == user.id
    )


def _ensure_can_manage(user: User, event: Event) -> None:
    if not can_manage_event(user, event):
        raise forbidden("You can only manage your own events")


def _ensure_admin(user: User) -> None:
    if user.role != UserRole.ADMIN.value:
        raise forbidden("Administrator access is required")


def get_event(
    db: Session,
    event_id: int,
    *,
    user: User | None = None,
) -> Event:
    event = db.scalar(_event_statement().where(Event.id == event_id))

    if event is None:
        raise not_found("Event")

    if (
        not event.is_active or event.status != EventStatus.PUBLISHED.value
    ) and not can_manage_event(user, event):
        # Do not reveal the existence of drafts to unauthorised callers.
        raise not_found("Event")

    return event


def get_event_for_management(
    db: Session, event_id: int, *, for_update: bool = False
) -> Event:
    # Inventory edits must read the latest seat count after any booking commits.
    stmt = _event_statement().where(Event.id == event_id)
    if for_update:
        stmt = stmt.with_for_update(of=Event).execution_options(populate_existing=True)
    event = db.scalar(stmt)

    if event is None:
        raise not_found("Event")

    return event


def _validate_category(db: Session, category_id: int) -> Category:
    category = db.get(Category, category_id)

    if category is None or not category.is_active:
        raise invalid("Category does not exist or is inactive")

    return category


def _validate_venue(db: Session, venue_id: int | None) -> Venue | None:
    if venue_id is None:
        return None

    venue = db.get(Venue, venue_id)

    if venue is None or not venue.is_active:
        raise invalid("Venue does not exist or is inactive")

    return venue


def _event_type_value(value: EventType | str) -> str:
    return value.value if isinstance(value, EventType) else value


def _validate_meeting_url(
    event_type: str,
    meeting_url: str | None,
) -> str | None:
    if event_type == EventType.PHYSICAL.value:
        return None

    if not meeting_url:
        raise invalid("online_meeting_url is required for online and hybrid events")

    return meeting_url


def _validate_times(
    *,
    start: datetime,
    end: datetime,
    registration_start: datetime | None,
    registration_end: datetime | None,
) -> None:
    if end <= start:
        raise invalid("end_datetime must be after start_datetime")

    if (
        registration_start is not None
        and registration_end is not None
        and registration_end <= registration_start
    ):
        raise invalid("registration_end must be after registration_start")

    if registration_end is not None and registration_end > start:
        raise invalid("registration_end must not be after start_datetime")


def _filter_conditions(
    filters: EventFilters,
    *,
    published_only: bool,
    organizer_id: int | None,
    include_inactive: bool,
) -> list:
    conditions: list = []

    if published_only:
        conditions.append(Event.status == EventStatus.PUBLISHED.value)
    elif filters.status is not None:
        conditions.append(Event.status == filters.status.value)

    if not include_inactive:
        conditions.append(Event.is_active.is_(True))

    if organizer_id is not None:
        conditions.append(Event.organizer_id == organizer_id)

    if filters.category_id is not None:
        conditions.append(Event.category_id == filters.category_id)

    if filters.category:
        conditions.append(
            Event.category.has(func.lower(Category.slug) == filters.category.lower())
        )

    if filters.city:
        conditions.append(
            Event.venue.has(func.lower(Venue.city) == filters.city.lower())
        )

    if filters.event_type is not None:
        conditions.append(Event.event_type == filters.event_type.value)

    if filters.date_from is not None:
        conditions.append(
            Event.start_datetime
            >= datetime.combine(filters.date_from, time.min, tzinfo=UTC)
        )

    if filters.date_to is not None:
        conditions.append(
            Event.start_datetime
            <= datetime.combine(filters.date_to, time.max, tzinfo=UTC)
        )

    if filters.min_price is not None:
        conditions.append(Event.ticket_price >= Decimal(filters.min_price))

    if filters.max_price is not None:
        conditions.append(Event.ticket_price <= Decimal(filters.max_price))

    if filters.q:
        pattern = f"%{filters.q}%"
        conditions.append(
            or_(
                Event.title.ilike(pattern),
                Event.short_description.ilike(pattern),
                Event.description.ilike(pattern),
            )
        )

    return conditions


def _ordered_statement(statement, filters: EventFilters):
    column = getattr(Event, filters.sort_by.value)

    if filters.sort_order == SortOrder.DESC:
        return statement.order_by(column.desc(), Event.id.asc())

    return statement.order_by(column.asc(), Event.id.asc())


def _paginate(
    db: Session,
    *,
    conditions: list,
    filters: EventFilters,
    pagination: PaginationParams,
) -> Page:
    total = db.scalar(select(func.count()).select_from(Event).where(*conditions)) or 0

    statement = _ordered_statement(
        _event_statement().where(*conditions),
        filters,
    )
    statement = statement.offset((pagination.page - 1) * pagination.page_size).limit(
        pagination.page_size
    )

    items = list(db.scalars(statement).unique())

    return Page.build(
        items,
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


def list_events(
    db: Session,
    *,
    pagination: PaginationParams,
    filters: EventFilters,
    user: User | None = None,
) -> Page:
    is_admin = user is not None and user.role == UserRole.ADMIN.value
    conditions = _filter_conditions(
        filters,
        published_only=not is_admin,
        organizer_id=None,
        include_inactive=is_admin,
    )

    return _paginate(
        db,
        conditions=conditions,
        filters=filters,
        pagination=pagination,
    )


def list_organizer_events(
    db: Session,
    *,
    user: User,
    pagination: PaginationParams,
    filters: EventFilters,
) -> Page[ManagedEventSummary]:
    organizer_id = None if user.role == UserRole.ADMIN.value else user.id
    conditions = _filter_conditions(
        filters,
        published_only=False,
        organizer_id=organizer_id,
        include_inactive=True,
    )

    page = _paginate(
        db,
        conditions=conditions,
        filters=filters,
        pagination=pagination,
    )
    # Aggregate only the authorized page instead of downloading each event's
    # registrations and tickets separately in the browser.
    items = {e.id: ManagedEventSummary.model_validate(e) for e in page.items}
    if items:
        totals = (
            select(
                Registration.event_id,
                func.count(Registration.id),
                func.sum(Registration.total_amount).filter(
                    Registration.status == RegistrationStatus.CONFIRMED.value
                ),
            )
            .where(Registration.event_id.in_(items.keys()))
            .group_by(Registration.event_id)
        )
        for event_id, count, revenue in db.execute(totals):
            items[event_id].registration_count = count
            items[event_id].confirmed_revenue = revenue or Decimal("0.00")

    return Page[ManagedEventSummary].build(
        list(items.values()),
        total=page.total,
        page=page.page,
        page_size=page.page_size,
    )


def _reload(db: Session, event_id: int) -> Event:
    event = db.scalar(_event_statement().where(Event.id == event_id))

    if event is None:  # pragma: no cover - defensive
        raise not_found("Event")

    return event


def create_event(
    db: Session,
    *,
    user: User,
    data: EventCreate,
) -> Event:
    if user.role not in {UserRole.ORGANIZER.value, UserRole.ADMIN.value}:
        raise forbidden("Only organizers and administrators can create events")

    _validate_category(db, data.category_id)
    venue = _validate_venue(db, data.venue_id)

    if venue is not None and data.capacity > venue.capacity:
        raise invalid("Event capacity cannot exceed venue capacity")

    event = Event(
        organizer_id=user.id,
        category_id=data.category_id,
        venue_id=data.venue_id,
        title=data.title,
        slug=unique_slug(
            db,
            Event,
            data.slug or data.title,
            fallback="event",
        ),
        description=data.description,
        short_description=data.short_description,
        event_type=data.event_type.value,
        online_meeting_url=_validate_meeting_url(
            data.event_type.value,
            data.online_meeting_url,
        ),
        banner_url=data.banner_url,
        start_datetime=data.start_datetime,
        end_datetime=data.end_datetime,
        registration_start=data.registration_start,
        registration_end=data.registration_end,
        capacity=data.capacity,
        available_seats=data.capacity,
        ticket_price=data.ticket_price,
        is_free=data.ticket_price == Decimal("0.00"),
        currency=data.currency,
        status=EventStatus.DRAFT.value,
        is_featured=False,
        is_active=True,
    )

    db.add(event)
    commit(db, conflict_message="An event with this slug already exists")

    return _reload(db, event.id)


def update_event(
    db: Session,
    *,
    event_id: int,
    user: User,
    data: EventUpdate,
) -> Event:
    event = get_event_for_management(db, event_id, for_update=True)
    _ensure_can_manage(user, event)

    changes = data.model_dump(exclude_unset=True)

    if "is_featured" in changes:
        _ensure_admin(user)

        if changes["is_featured"] is None:
            raise invalid("is_featured cannot be null")

    if "slug" in changes:
        slug = changes.pop("slug")

        if slug is not None:
            changes["slug"] = unique_slug(
                db,
                Event,
                slug,
                fallback=event.title,
                exclude_id=event.id,
            )

    if "category_id" in changes:
        _validate_category(db, changes["category_id"])

    if "venue_id" in changes or "capacity" in changes:
        venue = _validate_venue(db, changes.get("venue_id", event.venue_id))
        if venue and changes.get("capacity", event.capacity) > venue.capacity:
            raise invalid("Event capacity cannot exceed venue capacity")

    start = as_aware(changes.get("start_datetime", event.start_datetime))
    end = as_aware(changes.get("end_datetime", event.end_datetime))
    registration_start = (
        as_aware(changes["registration_start"])
        if changes.get("registration_start") is not None
        else (
            as_aware(event.registration_start)
            if event.registration_start is not None
            else None
        )
    )
    registration_end = (
        as_aware(changes["registration_end"])
        if changes.get("registration_end") is not None
        else (
            as_aware(event.registration_end)
            if event.registration_end is not None
            else None
        )
    )

    if "registration_start" in changes and changes["registration_start"] is None:
        registration_start = None

    if "registration_end" in changes and changes["registration_end"] is None:
        registration_end = None

    _validate_times(
        start=start,
        end=end,
        registration_start=registration_start,
        registration_end=registration_end,
    )

    event_type = _event_type_value(changes.get("event_type", event.event_type))
    meeting_url = changes.get(
        "online_meeting_url",
        event.online_meeting_url,
    )
    changes["event_type"] = event_type
    changes["online_meeting_url"] = _validate_meeting_url(
        event_type,
        meeting_url,
    )

    increased_capacity = changes.get("capacity", event.capacity) > event.capacity
    if "capacity" in changes:
        capacity = changes["capacity"]
        sold = event.capacity - event.available_seats

        if capacity < sold:
            raise conflict("Capacity cannot be less than already registered seats")

        event.available_seats = event.available_seats + (capacity - event.capacity)

    if "ticket_price" in changes:
        changes["is_free"] = changes["ticket_price"] == Decimal("0.00")

    for field, value in changes.items():
        if value is None and field in _NON_NULLABLE_UPDATE_FIELDS:
            raise invalid(f"{field} cannot be null")

        setattr(event, field, value)

    if increased_capacity:
        db.flush()
        registration_service.promote_waitlist(db, event_id=event.id)
    registration_service.commit_inventory(
        db, conflict_message="An event with this slug already exists"
    )

    return _reload(db, event.id)


def publish_event(db: Session, *, event_id: int, user: User) -> Event:
    event = get_event_for_management(db, event_id)
    _ensure_can_manage(user, event)

    if event.status == EventStatus.PUBLISHED.value:
        raise conflict("Event is already published")

    if event.status == EventStatus.COMPLETED.value:
        raise conflict("Completed events cannot be published")

    if as_aware(event.end_datetime) <= datetime.now(UTC):
        raise invalid("Cannot publish an event that has already ended")

    event.status = EventStatus.PUBLISHED.value
    commit(db, conflict_message="Could not publish the event")

    return _reload(db, event.id)


def cancel_event(db: Session, *, event_id: int, user: User) -> Event:
    # A concurrent cancellation must observe the committed state before
    # creating any further notifications.
    event = db.get(Event, event_id, with_for_update=True, populate_existing=True)
    if event is None:
        raise not_found("Event")
    _ensure_can_manage(user, event)

    if event.status == EventStatus.CANCELLED.value:
        raise conflict("Event is already cancelled")

    if event.status == EventStatus.COMPLETED.value:
        raise conflict("Completed events cannot be cancelled")

    event.status = EventStatus.CANCELLED.value

    from app.services.user_features_service import create_notification

    # Snapshot only the fields needed for individual, post-commit messages.
    attendees = db.execute(
        select(User.id, User.full_name, User.email)
        .join(Registration, Registration.user_id == User.id)
        .where(
            Registration.event_id == event.id,
            Registration.status.in_(
                [RegistrationStatus.PENDING.value, RegistrationStatus.CONFIRMED.value]
            ),
        )
        .distinct()
    ).all()
    for attendee in attendees:
        create_notification(
            db,
            user_id=attendee.id,
            type="event_cancelled",
            title="Event cancelled",
            message=(f'The event "{event.title}" you booked has been cancelled.'),
        )
    commit(db, conflict_message="Could not cancel the event")

    for attendee in attendees:
        try:
            email_service.send_event_cancelled_email(user=attendee, event=event)
        except Exception:
            logger.warning("Could not prepare event cancellation email")
    return _reload(db, event.id)


def change_event_status(
    db: Session,
    *,
    event_id: int,
    user: User,
    data: EventStatusChange,
) -> Event:
    event = get_event_for_management(db, event_id)
    _ensure_admin(user)

    if data.status == EventStatus.CANCELLED:
        if event.status == EventStatus.CANCELLED.value:
            return event
        return cancel_event(db, event_id=event_id, user=user)

    if data.status == EventStatus.PUBLISHED and as_aware(
        event.end_datetime
    ) <= datetime.now(UTC):
        raise invalid("Cannot publish an event that has already ended")

    event.status = data.status.value
    commit(db, conflict_message="Could not change the event status")

    return _reload(db, event.id)


def delete_event(db: Session, *, event_id: int, user: User) -> None:
    event = get_event_for_management(db, event_id, for_update=True)
    _ensure_can_manage(user, event)

    if event.status == EventStatus.COMPLETED.value:
        raise conflict("Completed events cannot be deleted")

    if event.status == EventStatus.PUBLISHED.value:
        # Preserve the public record and notify via cancellation.
        cancel_event(db, event_id=event_id, user=user)
        return

    if db.scalar(
        select(Registration.id).where(Registration.event_id == event.id).limit(1)
    ):
        raise conflict("Events with bookings must be retained")
    db.delete(event)
    commit(db, conflict_message="Could not delete the event")


__all__ = [
    "can_manage_event",
    "cancel_event",
    "change_event_status",
    "create_event",
    "delete_event",
    "get_event",
    "get_event_for_management",
    "list_events",
    "list_organizer_events",
    "publish_event",
    "update_event",
]
