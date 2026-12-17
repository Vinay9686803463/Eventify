"""Favorites and notifications for signed-in users.

Favorites are idempotent (add/remove can be retried safely).
Notifications are read-only for clients except read-state updates;
rows are created by domain flows (registration, check-in, etc.).
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import AppError
from app.models.event import Event, EventStatus
from app.models.favorite import Favorite
from app.models.notification import Notification
from app.models.registration import Registration, RegistrationStatus
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User


def _favorite_payload(favorite: Favorite) -> dict:
    event = favorite.event
    return {
        "id": favorite.id,
        "user_id": favorite.user_id,
        "event_id": favorite.event_id,
        "created_at": favorite.created_at,
        "event_title": event.title if event else None,
        "event_slug": event.slug if event else None,
    }


def list_favorites(db: Session, *, user: User) -> list[dict]:
    favorites = list(
        db.scalars(
            select(Favorite)
            .options(joinedload(Favorite.event))
            .where(Favorite.user_id == user.id)
            .order_by(Favorite.created_at.desc(), Favorite.id.desc())
        )
    )
    return [_favorite_payload(fav) for fav in favorites]


def add_favorite(db: Session, *, user: User, event_id: int) -> dict:
    event = db.get(Event, event_id)
    if not event or not event.is_active or event.status != EventStatus.PUBLISHED.value:
        raise AppError("Event not found", status_code=404, code="not_found")

    lookup = (
        select(Favorite)
        .options(joinedload(Favorite.event))
        .where(Favorite.user_id == user.id, Favorite.event_id == event_id)
    )
    existing = db.scalar(lookup)
    if existing is not None:
        return _favorite_payload(existing)

    favorite = Favorite(user_id=user.id, event_id=event_id)
    favorite.event = event
    db.add(favorite)
    try:
        db.commit()
    except IntegrityError:
        # Concurrent identical requests can both pass the first lookup.
        db.rollback()
        winner = db.scalar(lookup)
        if winner is None:
            raise
        return _favorite_payload(winner)
    db.refresh(favorite)
    return _favorite_payload(favorite)


def remove_favorite(db: Session, *, user: User, event_id: int) -> None:
    db.execute(
        delete(Favorite).where(
            Favorite.user_id == user.id, Favorite.event_id == event_id
        )
    )
    db.commit()


def list_notifications(db: Session, *, user: User) -> list[Notification]:
    return list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .limit(100)
        )
    )


def mark_notification_read(
    db: Session, *, user: User, notification_id: int
) -> Notification:
    notification = db.get(Notification, notification_id)
    if notification is None or notification.user_id != user.id:
        raise AppError("Notification not found", status_code=404, code="not_found")
    if not notification.is_read:
        notification.is_read = True
        db.commit()
        db.refresh(notification)
    return notification


def mark_all_notifications_read(db: Session, *, user: User) -> int:
    notifications = list(
        db.scalars(
            select(Notification).where(
                Notification.user_id == user.id, Notification.is_read.is_(False)
            )
        )
    )
    for notification in notifications:
        notification.is_read = True
    if notifications:
        db.commit()
    return len(notifications)


def create_notification(
    db: Session,
    *,
    user_id: int,
    type: str,
    title: str,
    message: str,
) -> Notification:
    """Insert one in-app notification (flushed; caller controls commit)."""
    notification = Notification(
        user_id=user_id, type=type, title=title, message=message, is_read=False
    )
    db.add(notification)
    db.flush()
    return notification


_ACTIVE_REGISTRATION_STATUSES = (
    RegistrationStatus.CONFIRMED.value,
    RegistrationStatus.PENDING.value,
    RegistrationStatus.WAITLISTED.value,
)


def _iso(value) -> str | None:
    if value is None:
        return None
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def _event_summary(event: Event) -> dict:
    return {
        "id": event.id,
        "title": event.title,
        "start_time": _iso(event.start_time),
        "end_time": _iso(event.end_time),
        "status": event.status,
        "ticket_price": str(event.base_price),
        "is_free": bool(event.is_free),
        "banner_url": event.banner_url,
        "venue": (
            {"name": event.venue.name, "city": event.venue.city}
            if event.venue is not None
            else None
        ),
        "category": (
            {"name": event.category.name} if event.category is not None else None
        ),
    }


def _registration_summary(reg: Registration) -> dict:
    event = reg.event
    return {
        "id": reg.id,
        "registration_number": reg.registration_number,
        "status": reg.status,
        "quantity": reg.quantity,
        "total_amount": str(reg.total_amount),
        "created_at": _iso(reg.created_at),
        "event": (
            {
                "id": event.id,
                "title": event.title,
                "start_time": _iso(event.start_time),
                "venue": (
                    {"name": event.venue.name, "city": event.venue.city}
                    if event.venue is not None
                    else None
                ),
            }
            if event is not None
            else None
        ),
    }


def _ticket_summary(ticket: Ticket) -> dict:
    reg = ticket.registration
    event = reg.event if reg is not None else None
    return {
        "id": ticket.id,
        "ticket_number": ticket.ticket_number,
        "status": ticket.status,
        "created_at": _iso(ticket.created_at),
        "event_id": event.id if event is not None else None,
        "event_title": event.title if event is not None else None,
    }


def _notification_summary(note: Notification) -> dict:
    return {
        "id": note.id,
        "type": note.type,
        "title": note.title,
        "message": note.message,
        "is_read": bool(note.is_read),
        "created_at": _iso(note.created_at),
    }


def get_dashboard_summary(db: Session, *, user: User) -> dict:
    """Return all attendee dashboard data in one HTTP response.

    All counts use aggregate queries; recent records use eager loading so no
    N+1 queries are issued. The caller (route dependency) already validates
    the session and scopes all reads to ``user.id``.
    """
    now = datetime.now(UTC)
    upcoming = (
        select(Registration.id)
        .join(Event, Event.id == Registration.event_id)
        .where(
            Registration.user_id == user.id,
            Registration.status.in_(_ACTIVE_REGISTRATION_STATUSES),
            or_(Registration.expires_at.is_(None), Registration.expires_at > now),
            Event.status == EventStatus.PUBLISHED.value,
            Event.is_active.is_(True),
            Event.start_time > now,
        )
    )

    # Single aggregate round-trip for all counts (subqueries) — important
    # when each Neon round-trip costs hundreds of ms.
    counts_row = db.execute(
        select(
            func.count(Registration.id),
            select(func.count()).select_from(upcoming.subquery()).scalar_subquery(),
            select(func.count(Ticket.id))
            .join(Registration, Ticket.registration_id == Registration.id)
            .join(Event, Event.id == Registration.event_id)
            .where(
                Registration.user_id == user.id,
                Registration.status == RegistrationStatus.CONFIRMED.value,
                Ticket.status == TicketStatus.ISSUED.value,
                Event.status == EventStatus.PUBLISHED.value,
                Event.is_active.is_(True),
            )
            .scalar_subquery(),
            select(func.count(Favorite.id))
            .where(Favorite.user_id == user.id)
            .scalar_subquery(),
            select(func.count(Notification.id))
            .where(
                Notification.user_id == user.id,
                Notification.is_read.is_(False),
            )
            .scalar_subquery(),
        ).where(Registration.user_id == user.id)
    ).one()
    (
        registrations_total,
        upcoming_events,
        tickets_total,
        saved_events_total,
        unread_notifications,
    ) = (int(v or 0) for v in counts_row)

    # The next booking can be older than the five most recent registrations.
    # Fetch both small sets in one query and retain the history separately.
    recent_ids = (
        select(Registration.id)
        .where(Registration.user_id == user.id)
        .order_by(Registration.created_at.desc(), Registration.id.desc())
        .limit(5)
    )
    next_ids = upcoming.order_by(Event.start_time, Registration.id).limit(4).subquery()
    rows = db.execute(
        select(Registration, next_ids.c.id)
        .outerjoin(next_ids, Registration.id == next_ids.c.id)
        .options(joinedload(Registration.event).joinedload(Event.venue))
        .where(or_(Registration.id.in_(recent_ids), next_ids.c.id.is_not(None)))
        .order_by(Registration.created_at.desc(), Registration.id.desc())
    ).all()
    recent_registrations = [_registration_summary(reg) for reg, _ in rows[:5]]
    next_bookings = sorted(
        (reg for reg, upcoming_id in rows if upcoming_id is not None),
        key=lambda reg: (reg.event.start_time, reg.id),
    )

    recent_tickets = [
        _ticket_summary(ticket)
        for ticket in db.scalars(
            select(Ticket)
            .options(joinedload(Ticket.registration).joinedload(Registration.event))
            .join(Registration, Ticket.registration_id == Registration.id)
            .where(Registration.user_id == user.id)
            .order_by(Ticket.created_at.desc(), Ticket.id.desc())
            .limit(5)
        )
    ]

    notifications = [
        _notification_summary(note)
        for note in db.scalars(
            select(Notification)
            .where(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .limit(10)
        )
    ]

    recommended = [
        _event_summary(event)
        for event in db.scalars(
            select(Event)
            .options(joinedload(Event.category), joinedload(Event.venue))
            .where(
                Event.status == EventStatus.PUBLISHED.value,
                Event.is_active.is_(True),
                Event.start_time > now,
            )
            .order_by(Event.start_time.asc())
            .limit(4)
        )
    ]

    return {
        "stats": {
            "upcoming_events": upcoming_events,
            "registrations": registrations_total,
            "tickets": tickets_total,
            "saved_events": saved_events_total,
            "unread_notifications": unread_notifications,
        },
        "recent_registrations": recent_registrations,
        "upcoming_registrations": [_registration_summary(reg) for reg in next_bookings],
        "recent_tickets": recent_tickets,
        "notifications": notifications,
        "recommended_events": recommended,
    }
