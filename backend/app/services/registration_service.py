from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from secrets import token_hex

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.exceptions import AppError
from app.models.event import Event, EventStatus
from app.models.registration import Registration, RegistrationStatus, TicketType
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User, UserRole
from app.models.waitlist import WaitlistEntry, WaitlistStatus
from app.services.common import commit

PAID_RESERVATION_MINUTES = 15
logger = logging.getLogger(__name__)


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _ensure_aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _generate_registration_number() -> str:
    return f"REG-{_utcnow().strftime('%Y%m%d%H%M%S')}-{token_hex(4).upper()}"


def _generate_ticket_number() -> str:
    return f"TKT-{token_hex(6).upper()}"


def _is_registration_open(event: Event, now: datetime) -> bool:
    if not event.is_active or event.status != EventStatus.PUBLISHED.value:
        return False
    start = _ensure_aware(event.start_time)
    end = _ensure_aware(event.end_time)
    # Registration is based on the explicit window when provided;
    # otherwise it stays open until the event ends.
    if end and now >= end:
        return False
    open_at = _ensure_aware(event.registration_open_at)
    close_at = _ensure_aware(event.registration_close_at)
    if open_at and now < open_at:
        return False
    if close_at and now > close_at:
        return False
    # If no explicit open time, allow registration for published future/ongoing events.
    if open_at is None and start and now > end:
        return False
    return True


def _event_or_404(db: Session, event_id: int) -> Event:
    event = db.get(Event, event_id)
    if event is None:
        raise AppError("Event not found", status_code=404, code="not_found")
    # SQLite may return naive datetimes; normalize for comparisons.
    event.start_time = _ensure_aware(event.start_time)
    event.end_time = _ensure_aware(event.end_time)
    event.registration_open_at = _ensure_aware(event.registration_open_at)
    event.registration_close_at = _ensure_aware(event.registration_close_at)
    return event


def _ticket_type_or_404(db: Session, event_id: int, ticket_type_id: int) -> TicketType:
    ticket_type = db.get(TicketType, ticket_type_id)
    if ticket_type is None or ticket_type.event_id != event_id:
        raise AppError("Ticket type not found", status_code=404, code="not_found")
    return ticket_type


def _active_registration_for_user(
    db: Session, user_id: int, event_id: int
) -> Registration | None:
    return db.scalar(
        select(Registration).where(
            Registration.user_id == user_id,
            Registration.event_id == event_id,
            Registration.status.in_(
                [
                    RegistrationStatus.PENDING.value,
                    RegistrationStatus.CONFIRMED.value,
                    RegistrationStatus.WAITLISTED.value,
                ]
            ),
        )
    )


def list_event_waitlist(db: Session, *, event: Event, actor: User):
    _assert_can_manage_event(event, actor)
    return db.scalars(
        select(WaitlistEntry)
        .where(WaitlistEntry.event_id == event.id)
        .order_by(WaitlistEntry.joined_at, WaitlistEntry.id)
    ).all()


def _notify_waitlist(db, entry, event, message, *, choose=False):
    """Persist the notice with the booking; send only after a successful commit."""
    from app.services import email_service
    from app.services.user_features_service import create_notification

    create_notification(
        db,
        user_id=entry.user_id,
        type="waitlist_update",
        title="Waitlist update",
        message=f"{event.title}: {message}",
    )
    if email_service.is_configured():
        db.info.setdefault("waitlist_mail", []).append(
            (
                db.get_transaction(),
                entry.user_id,
                event.title,
                event.id,
                message,
                choose,
            )
        )


def commit_inventory(
    db: Session, *, conflict_message="Inventory changed; please retry"
):
    from app.services import email_service

    pending = db.info.pop("waitlist_mail", [])
    current = db.get_transaction()
    recipients = {item[1] for item in pending if item[0] is current}
    users = {}
    if recipients:
        rows = db.execute(
            select(User.id, User.email, User.full_name).where(User.id.in_(recipients))
        )
        users = {row.id: row for row in rows}
    commit(db, conflict_message=conflict_message)
    for transaction, user_id, title, event_id, message, choose in pending:
        if transaction is not current:
            continue
        try:
            user = users.get(user_id)
            if user:
                email_service.send_waitlist_email(
                    user=user,
                    title=title,
                    event_id=event_id,
                    message=message,
                    choose=choose,
                )
        except Exception:
            logger.warning("Could not prepare waitlist email")


def promote_waitlist(db: Session, *, event_id: int) -> int:
    """Promote oldest waiting users into registrations when seats free.

    FIFO by joined_at. Idempotent/safe to call repeatedly. Caller controls commit.
    """
    event = db.execute(
        select(Event).where(Event.id == event_id).with_for_update()
    ).scalar_one_or_none()
    if (
        event is None
        or event.status != EventStatus.PUBLISHED.value
        or not event.is_active
    ):
        return 0
    now = _utcnow()
    if not _is_registration_open(event, now):
        return 0

    promoted = 0
    entries = list(
        db.scalars(
            select(WaitlistEntry)
            .join(User, User.id == WaitlistEntry.user_id)
            .where(
                User.is_active.is_(True),
                WaitlistEntry.event_id == event_id,
                WaitlistEntry.status == WaitlistStatus.WAITING.value,
            )
            .order_by(WaitlistEntry.joined_at.asc(), WaitlistEntry.id.asc())
        )
    )
    if not entries:
        return 0
    has_types, bookable = _ticket_stock(db, event)
    if not bookable:
        return 0
    active_users = set(
        db.scalars(
            select(Registration.user_id).where(
                Registration.event_id == event_id,
                Registration.status.in_(["confirmed", "pending", "waitlisted"]),
            )
        )
    )
    for entry in entries:
        if event.available_seats <= 0:
            break
        if entry.user_id in active_users:
            entry.status = WaitlistStatus.PROMOTED.value
            entry.notified_at = now
            continue
        # Only promote when a no-ticket-type flow is possible (simple/free default).
        if has_types:
            # Cannot safely auto-pick a paid ticket type;
            # mark notified for manual action.
            if entry.notified_at is None:
                entry.notified_at = now
                _notify_waitlist(
                    db,
                    entry,
                    event,
                    "A seat opened. Choose a ticket type while seats are available.",
                    choose=True,
                )
            continue
        if event.available_seats < 1:
            break
        seat_result = db.execute(
            update(Event)
            .where(Event.id == event.id, Event.available_seats >= 1)
            .values(available_seats=Event.available_seats - 1)
        )
        if seat_result.rowcount != 1:
            db.refresh(event)
            continue
        total_amount = _booking_amount(event.base_price, 1)
        reg = _prepare_registration(
            db,
            user_id=entry.user_id,
            event_id=event.id,
            ticket_type_id=None,
            quantity=1,
            total_amount=total_amount,
            now=now,
        )
        db.flush()
        if reg.status == RegistrationStatus.CONFIRMED.value:
            _issue_tickets_for_registration(db, reg)
            _notify_booking(db, reg, confirmed=True)
        entry.status = WaitlistStatus.PROMOTED.value
        entry.notified_at = now
        _notify_waitlist(
            db,
            entry,
            event,
            "Your ticket is confirmed. See My Tickets."
            if reg.status == RegistrationStatus.CONFIRMED.value
            else "Complete demo payment in My Bookings within "
            f"{PAID_RESERVATION_MINUTES} minutes.",
        )
        promoted += 1
        db.refresh(event)
    if promoted or entries:
        db.flush()
    return promoted


def expire_stale_pending_registrations(
    db: Session, *, event_id: int | None = None
) -> int:
    """Expire pending paid reservations whose payment window elapsed.

    Expired reservations release seats. This is safe to call opportunistically.
    """
    now = _utcnow()
    stmt = select(Registration).where(
        Registration.status == RegistrationStatus.PENDING.value,
        Registration.expires_at.is_not(None),
        Registration.expires_at <= now,
    )
    if event_id is not None:
        stmt = stmt.where(Registration.event_id == event_id)
    # Lock inventory in the same order as registration/payment/cancellation.
    # Recheck pending status after waiting: another request may have paid or
    # already released these seats.
    events = {
        event.id: event
        for event in db.scalars(
            select(Event)
            .where(Event.id.in_(stmt.with_only_columns(Registration.event_id)))
            .order_by(Event.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    }
    if not events:
        return 0
    rows = db.scalars(
        stmt.where(Registration.event_id.in_(events.keys())).execution_options(
            populate_existing=True
        )
    ).all()
    count = 0
    affected_event_ids: set[int] = set()
    for reg in rows:
        event = events[reg.event_id]
        event.available_seats = min(
            event.capacity, event.available_seats + reg.quantity
        )
        affected_event_ids.add(event.id)
        reg.status = RegistrationStatus.EXPIRED.value
        reg.updated_at = now
        count += 1
    if count:
        db.flush()
        for eid in affected_event_ids:
            promote_waitlist(db, event_id=eid)
    return count


def _ticket_stock(db, event):
    """Distinguish general admission from scheduled, inactive and sold-out tiers."""
    types = list_event_ticket_types(db, event.id, include_inactive=True)
    if not types:
        return False, event.available_seats
    now = _utcnow()
    active = [tt for tt in types if _on_sale(tt, now)]
    if not active:
        return True, None
    return True, min(event.available_seats, sum(tt.remaining for tt in active))


def _on_sale(tt: TicketType, now: datetime) -> bool:
    start = _ensure_aware(tt.sales_start)
    end = _ensure_aware(tt.sales_end)
    return tt.is_active and (not start or start <= now) and (not end or now <= end)


def get_event_availability(
    db: Session, event_id: int, *, user: User | None = None
) -> dict:
    event = _event_or_404(db, event_id)
    if not event.is_active or event.status != EventStatus.PUBLISHED.value:
        raise AppError("Event not found", status_code=404, code="not_found")
    if expire_stale_pending_registrations(db, event_id=event.id):
        commit_inventory(db)
        db.refresh(event)
    now = _utcnow()
    waiting = (
        user is not None
        and db.scalar(
            select(WaitlistEntry.id).where(
                WaitlistEntry.event_id == event.id,
                WaitlistEntry.user_id == user.id,
                WaitlistEntry.status == WaitlistStatus.WAITING.value,
            )
        )
        is not None
    )
    has_types, stock = _ticket_stock(db, event)
    opened = _is_registration_open(event, now) and stock is not None
    return {
        "event_id": event.id,
        "capacity": event.capacity,
        "available_seats": stock or 0,
        "is_registration_open": opened,
        "requires_ticket_type": has_types,
        "registration_open_at": event.registration_open_at,
        "registration_close_at": event.registration_close_at,
        "waitlist_enabled": opened
        and stock == 0
        and (user is None or not _active_registration_for_user(db, user.id, event.id)),
        "on_waitlist": waiting,
    }


def list_event_ticket_types(
    db: Session, event_id: int, *, include_inactive: bool = False
) -> list[TicketType]:
    _event_or_404(db, event_id)
    now = _utcnow()
    sold = (
        select(func.coalesce(func.sum(Registration.quantity), 0))
        .where(
            Registration.ticket_type_id == TicketType.id,
            or_(
                Registration.status == RegistrationStatus.CONFIRMED.value,
                and_(
                    Registration.status == RegistrationStatus.PENDING.value,
                    or_(
                        Registration.expires_at.is_(None), Registration.expires_at > now
                    ),
                ),
            ),
        )
        .correlate(TicketType)
        .scalar_subquery()
    )
    stmt = (
        select(TicketType, sold)
        .where(TicketType.event_id == event_id)
        .order_by(TicketType.price.asc(), TicketType.id.asc())
    )
    if not include_inactive:
        stmt = stmt.where(TicketType.is_active.is_(True))
    visible = []
    for tt, reserved in db.execute(stmt):
        if not include_inactive and not _on_sale(tt, now):
            continue
        tt.remaining = max(0, tt.quantity - reserved)
        visible.append(tt)
    return visible


def create_ticket_type(db: Session, *, event: Event, actor: User, data) -> TicketType:
    _assert_can_manage_event(event, actor)
    name = " ".join(data.name.split())
    existing = db.scalar(
        select(TicketType).where(
            TicketType.event_id == event.id, TicketType.name == name
        )
    )
    if existing:
        raise AppError(
            "Ticket type name already exists for this event",
            status_code=409,
            code="conflict",
        )
    if data.sales_start and data.sales_end and data.sales_end <= data.sales_start:
        raise AppError(
            "sales_end must be after sales_start",
            status_code=422,
            code="validation_error",
        )
    if data.quantity > event.capacity:
        raise AppError(
            "Ticket type quantity cannot exceed event capacity",
            status_code=422,
            code="validation_error",
        )
    tt = TicketType(
        event_id=event.id,
        name=name,
        description=data.description.strip() if data.description else None,
        price=Decimal(data.price),
        quantity=data.quantity,
        sales_start=data.sales_start,
        sales_end=data.sales_end,
        is_active=data.is_active,
    )
    db.add(tt)
    db.flush()
    promote_waitlist(db, event_id=event.id)
    commit_inventory(db)
    db.refresh(tt)
    return tt


def update_ticket_type(
    db: Session, *, event: Event, ticket_type: TicketType, actor: User, data
) -> TicketType:
    _assert_can_manage_event(event, actor)
    if data.name is not None:
        name = " ".join(data.name.split())
        existing = db.scalar(
            select(TicketType).where(
                TicketType.event_id == event.id,
                TicketType.name == name,
                TicketType.id != ticket_type.id,
            )
        )
        if existing:
            raise AppError(
                "Ticket type name already exists for this event",
                status_code=409,
                code="conflict",
            )
        ticket_type.name = name
    if data.description is not None:
        ticket_type.description = data.description.strip() or None
    if data.price is not None:
        ticket_type.price = Decimal(data.price)
    if data.quantity is not None:
        if data.quantity > event.capacity:
            raise AppError(
                "Ticket type quantity cannot exceed event capacity",
                status_code=422,
                code="validation_error",
            )
        if data.quantity < _ticket_type_sold_count(db, ticket_type.id):
            raise AppError(
                "Ticket quantity cannot be less than already reserved seats",
                status_code=409,
                code="conflict",
            )
        ticket_type.quantity = data.quantity
    if "sales_start" in data.model_fields_set:
        ticket_type.sales_start = data.sales_start
    if "sales_end" in data.model_fields_set:
        ticket_type.sales_end = data.sales_end
    if (
        ticket_type.sales_start
        and ticket_type.sales_end
        and _ensure_aware(ticket_type.sales_end)
        <= _ensure_aware(ticket_type.sales_start)
    ):
        raise AppError(
            "sales_end must be after sales_start",
            status_code=422,
            code="validation_error",
        )
    if data.is_active is not None:
        ticket_type.is_active = data.is_active
    db.flush()
    promote_waitlist(db, event_id=event.id)
    commit_inventory(db)
    db.refresh(ticket_type)
    return ticket_type


def _assert_can_manage_event(event: Event, actor: User) -> None:
    if actor.role == UserRole.ADMIN.value:
        return
    if actor.role == UserRole.ORGANIZER.value and event.organizer_id == actor.id:
        return
    raise AppError("Insufficient permissions", status_code=403, code="forbidden")


def _assert_ticket_type_available(ticket_type: TicketType, now: datetime) -> None:
    if not ticket_type.is_active:
        raise AppError("Ticket type is not active", status_code=409, code="conflict")
    start = _ensure_aware(ticket_type.sales_start)
    end = _ensure_aware(ticket_type.sales_end)
    if start and now < start:
        raise AppError(
            "Ticket sales have not started", status_code=409, code="conflict"
        )
    if end and now > end:
        raise AppError("Ticket sales have ended", status_code=409, code="conflict")


def _ticket_type_sold_count(db: Session, ticket_type_id: int) -> int:
    return int(
        db.scalar(
            select(func.coalesce(func.sum(Registration.quantity), 0)).where(
                Registration.ticket_type_id == ticket_type_id,
                Registration.status.in_(
                    [
                        RegistrationStatus.PENDING.value,
                        RegistrationStatus.CONFIRMED.value,
                    ]
                ),
            )
        )
        or 0
    )


def _issue_tickets_for_registration(
    db: Session, registration: Registration
) -> list[Ticket]:
    existing = list(
        db.scalars(
            select(Ticket)
            .where(Ticket.registration_id == registration.id)
            .order_by(Ticket.id.asc())
        )
    )
    if existing:
        return existing
    tickets: list[Ticket] = []
    for _ in range(registration.quantity):
        tickets.append(
            Ticket(
                registration_id=registration.id,
                ticket_type_id=registration.ticket_type_id,
                ticket_number=_generate_ticket_number(),
                status=TicketStatus.ISSUED.value,
                issued_at=_utcnow(),
            )
        )
    db.add_all(tickets)
    db.flush()
    return tickets


def _notify_booking(
    db: Session, registration: Registration, *, confirmed: bool
) -> None:
    """In-app notification on booking confirmation/cancellation.

    Called only on genuine status transitions (never on idempotent
    replays), so each transition notifies exactly once.
    """
    from app.services.user_features_service import create_notification

    event = db.get(Event, registration.event_id)
    event_title = event.title if event else "your event"
    if confirmed:
        create_notification(
            db,
            user_id=registration.user_id,
            type="booking_confirmed",
            title="Booking confirmed",
            message=(
                f"Your booking for {event_title} is confirmed. "
                f"Reference: {registration.registration_number}."
            ),
        )
    else:
        create_notification(
            db,
            user_id=registration.user_id,
            type="booking_cancelled",
            title="Booking cancelled",
            message=(
                f"Your booking for {event_title} "
                f"({registration.registration_number}) was cancelled "
                "and any reserved seats were released."
            ),
        )


def _booking_amount(price, quantity):
    total = (Decimal(price) * quantity).quantize(Decimal("0.01"))
    if total >= Decimal("100000000"):
        raise AppError(
            "Booking amount is too large", status_code=422, code="validation_error"
        )
    return total


def register_for_event(db: Session, *, event_id: int, user: User, data) -> Registration:
    now = _utcnow()
    # Lock event row when supported (Postgres). SQLite ignores FOR UPDATE.
    event = db.execute(
        select(Event).where(Event.id == event_id).with_for_update()
    ).scalar_one_or_none()
    if event is None:
        raise AppError("Event not found", status_code=404, code="not_found")

    expire_stale_pending_registrations(db, event_id=event.id)
    db.refresh(event)

    if not _is_registration_open(event, now):
        raise AppError(
            "Event registration is not open", status_code=409, code="conflict"
        )

    existing = _active_registration_for_user(db, user.id, event.id)
    if existing:
        raise AppError(
            "User is already registered for this event",
            status_code=409,
            code="conflict",
        )

    ticket_type = None
    unit_price = Decimal(event.base_price)
    if data.ticket_type_id is not None:
        ticket_type = _ticket_type_or_404(db, event.id, data.ticket_type_id)
        _assert_ticket_type_available(ticket_type, now)
        sold = _ticket_type_sold_count(db, ticket_type.id)
        if sold + data.quantity > ticket_type.quantity:
            raise AppError(
                "Requested ticket quantity is not available",
                status_code=409,
                code="conflict",
            )
        unit_price = Decimal(ticket_type.price)
    else:
        # Deactivating or scheduling a tier must not open cheaper general admission.
        configured = db.scalar(
            select(TicketType.id).where(TicketType.event_id == event.id).limit(1)
        )
        if configured:
            raise AppError(
                "ticket_type_id is required for this event",
                status_code=422,
                code="validation_error",
            )

    total_amount = _booking_amount(unit_price, data.quantity)
    # Atomic seat reservation (prevents overbooking under concurrency).
    seat_result = db.execute(
        update(Event)
        .where(Event.id == event.id, Event.available_seats >= data.quantity)
        .values(available_seats=Event.available_seats - data.quantity)
    )
    if seat_result.rowcount != 1:
        raise AppError("Event is sold out", status_code=409, code="conflict")

    registration = _prepare_registration(
        db,
        user_id=user.id,
        event_id=event.id,
        ticket_type_id=ticket_type.id if ticket_type else None,
        quantity=data.quantity,
        total_amount=total_amount,
        now=now,
    )
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            "User is already registered for this event",
            status_code=409,
            code="conflict",
        ) from exc

    if registration.status == RegistrationStatus.CONFIRMED.value:
        _issue_tickets_for_registration(db, registration)
        _notify_booking(db, registration, confirmed=True)

    db.execute(
        update(WaitlistEntry)
        .where(
            WaitlistEntry.user_id == user.id,
            WaitlistEntry.event_id == event.id,
            WaitlistEntry.status == WaitlistStatus.WAITING.value,
        )
        .values(status=WaitlistStatus.CONVERTED.value)
    )
    commit_inventory(db)
    db.refresh(registration)
    if registration.status == RegistrationStatus.CONFIRMED.value:
        _email_booking_outcome(db, registration, confirmed=True)
    return db.scalar(
        select(Registration)
        .options(selectinload(Registration.tickets))
        .where(Registration.id == registration.id)
    )


def _prepare_registration(
    db: Session,
    *,
    user_id: int,
    event_id: int,
    ticket_type_id: int | None,
    quantity: int,
    total_amount: Decimal,
    now: datetime,
) -> Registration:
    """Start a booking after reserving seats under the event lock.

    Direct bookings and waitlist promotions share the unique user/event row.
    A returning guest needs a fresh reference and cannot reuse old tickets.
    """
    registration = db.scalar(
        select(Registration).where(
            Registration.user_id == user_id,
            Registration.event_id == event_id,
            Registration.status.in_(
                [RegistrationStatus.CANCELLED.value, RegistrationStatus.EXPIRED.value]
            ),
        )
    )
    if registration is None:
        registration = Registration(user_id=user_id, event_id=event_id)
        db.add(registration)
    else:
        db.execute(delete(Ticket).where(Ticket.registration_id == registration.id))
        db.expire(registration, ["tickets"])

    paid = total_amount > 0
    registration.ticket_type_id = ticket_type_id
    registration.registration_number = _generate_registration_number()
    registration.status = (
        RegistrationStatus.PENDING.value if paid else RegistrationStatus.CONFIRMED.value
    )
    registration.quantity = quantity
    registration.total_amount = total_amount
    registration.registered_at = now
    registration.cancelled_at = None
    registration.expires_at = (
        now + timedelta(minutes=PAID_RESERVATION_MINUTES) if paid else None
    )
    registration.updated_at = now
    return registration


def _email_booking_outcome(
    db: Session, registration: Registration, *, confirmed: bool
) -> None:
    """Best-effort booking email after commit (never breaks the booking)."""
    try:
        from app.services import email_service

        if not email_service.is_configured():
            return
        user = db.get(User, registration.user_id)
        event = db.get(Event, registration.event_id)
        if user is not None and event is not None:
            email_service.send_booking_email(
                user=user,
                registration=registration,
                event=event,
                confirmed=confirmed,
            )
    except Exception:
        logger.warning("Could not prepare booking email")


def _load_registration_with_tickets(db: Session, registration_id: int) -> Registration:
    """Lock before a payment/cancellation transition, including concurrent retries."""
    # Acquire the event before reading ticket state. Admissions share this
    # lock with each other, but cannot race cancellation or inventory release.
    db.scalar(
        select(Event.id)
        .join(Registration, Registration.event_id == Event.id)
        .where(Registration.id == registration_id)
        .with_for_update(of=Event)
    )
    reg = db.scalar(
        select(Registration)
        .options(joinedload(Registration.event), selectinload(Registration.tickets))
        .where(Registration.id == registration_id)
        .with_for_update(of=Registration)
        .execution_options(populate_existing=True)
    )
    if reg is None:
        raise AppError("Registration not found", status_code=404, code="not_found")
    return reg


def _confirm_pending_registration(db: Session, reg: Registration) -> Registration:
    event = _event_or_404(db, reg.event_id)
    if event.status == EventStatus.CANCELLED.value:
        raise AppError("Event is cancelled", status_code=409, code="conflict")
    now = _utcnow()
    if reg.expires_at and _ensure_aware(reg.expires_at) <= now:
        expire_stale_pending_registrations(db, event_id=event.id)
        commit_inventory(db)
        raise AppError(
            "Registration reservation has expired", status_code=409, code="conflict"
        )
    if (
        not event.is_active
        or event.status != EventStatus.PUBLISHED.value
        or event.end_time <= now
    ):
        raise AppError("Event is not active", status_code=409, code="conflict")
    reg.status = RegistrationStatus.CONFIRMED.value
    reg.expires_at = None
    _issue_tickets_for_registration(db, reg)
    _notify_booking(db, reg, confirmed=True)
    db.commit()
    db.refresh(reg)
    _email_booking_outcome(db, reg, confirmed=True)
    return reg


def confirm_pending_registration_payment(
    db: Session, *, registration_id: int, actor: User
) -> Registration:
    """Mark a pending paid registration as confirmed after verified payment.

    Organizer/admin hook used by management flows; attendees use
    :func:`pay_demo_registration` for the simulated checkout payment.
    """
    reg = _load_registration_with_tickets(db, registration_id)
    event = _event_or_404(db, reg.event_id)
    _assert_can_manage_event(event, actor)
    if reg.status != RegistrationStatus.PENDING.value:
        raise AppError(
            "Only pending registrations can be confirmed",
            status_code=409,
            code="conflict",
        )
    return _confirm_pending_registration(db, reg)


def pay_demo_registration(
    db: Session, *, registration_id: int, actor: User, outcome: str
) -> Registration:
    """Apply a simulated payment outcome to the caller's own registration.

    * ``success`` — pending → confirmed and tickets are issued exactly
      once. Repeating a successful payment is idempotent (returns the
      confirmed registration without issuing duplicate tickets).
    * ``failed`` / ``cancelled`` — pending → cancelled via the normal
      cancellation path (seats released, waitlist promoted, no tickets).
      Repeating it on an already-cancelled registration is idempotent.

    Inventory was already reserved atomically at registration time, so
    confirming never decrements seats a second time. Only the booking
    owner (or an administrator) may submit a payment outcome.
    """
    reg = _load_registration_with_tickets(db, registration_id)
    if not (actor.role == UserRole.ADMIN.value or reg.user_id == actor.id):
        raise AppError("Insufficient permissions", status_code=403, code="forbidden")

    if outcome == "success":
        if reg.status == RegistrationStatus.CONFIRMED.value:
            return reg
        if reg.status != RegistrationStatus.PENDING.value:
            raise AppError(
                "Only a pending registration can be paid",
                status_code=409,
                code="conflict",
            )
        return _confirm_pending_registration(db, reg)

    # failed / cancelled demo payment
    if reg.status == RegistrationStatus.CONFIRMED.value:
        raise AppError(
            "A confirmed registration cannot be marked as failed",
            status_code=409,
            code="conflict",
        )
    if reg.status == RegistrationStatus.CANCELLED.value:
        return reg
    if reg.status != RegistrationStatus.PENDING.value:
        raise AppError(
            "Only a pending registration can fail payment",
            status_code=409,
            code="conflict",
        )
    return cancel_registration(db, registration_id=registration_id, actor=actor)


def list_my_registrations(db: Session, *, user: User) -> list[Registration]:
    # Opportunistic expiry sweep; commit only when work was done.
    now = _utcnow()
    has_stale = db.scalar(
        select(Registration.id)
        .where(
            Registration.status == RegistrationStatus.PENDING.value,
            Registration.expires_at.is_not(None),
            Registration.expires_at <= now,
        )
        .limit(1)
    )
    if has_stale:
        expired = expire_stale_pending_registrations(db)
        if expired:
            commit_inventory(db)
    stmt = (
        select(Registration)
        .options(
            selectinload(Registration.tickets),
            joinedload(Registration.event).joinedload(Event.venue),
        )
        .where(Registration.user_id == user.id)
        .order_by(Registration.created_at.desc(), Registration.id.desc())
    )
    return list(db.scalars(stmt).unique().all())


def get_registration(db: Session, *, registration_id: int, actor: User) -> Registration:
    reg = db.scalar(
        select(Registration)
        .options(
            selectinload(Registration.tickets),
            joinedload(Registration.event).joinedload(Event.venue),
        )
        .where(Registration.id == registration_id)
    )
    if reg is None:
        raise AppError("Registration not found", status_code=404, code="not_found")
    if actor.role == UserRole.ADMIN.value or reg.user_id == actor.id:
        return reg
    event = _event_or_404(db, reg.event_id)
    if actor.role == UserRole.ORGANIZER.value and event.organizer_id == actor.id:
        return reg
    raise AppError("Insufficient permissions", status_code=403, code="forbidden")


def cancel_registration(
    db: Session, *, registration_id: int, actor: User
) -> Registration:
    reg = _load_registration_with_tickets(db, registration_id)
    if not (actor.role == UserRole.ADMIN.value or reg.user_id == actor.id):
        raise AppError("Insufficient permissions", status_code=403, code="forbidden")
    if reg.status == RegistrationStatus.CANCELLED.value:
        return reg
    if reg.status not in {
        RegistrationStatus.PENDING.value,
        RegistrationStatus.CONFIRMED.value,
    }:
        raise AppError(
            "Only pending or confirmed registrations can be cancelled",
            status_code=409,
            code="conflict",
        )
    if any(ticket.status == TicketStatus.CHECKED_IN.value for ticket in reg.tickets):
        raise AppError(
            "A booking cannot be cancelled after check-in",
            status_code=409,
            code="already_checked_in",
        )

    event = _event_or_404(db, reg.event_id)
    now = _utcnow()
    reg.status = RegistrationStatus.CANCELLED.value
    reg.cancelled_at = now
    reg.updated_at = now
    event.available_seats = min(event.capacity, event.available_seats + reg.quantity)
    for ticket in reg.tickets:
        ticket.status = TicketStatus.VOID.value
    _notify_booking(db, reg, confirmed=False)
    db.flush()
    promote_waitlist(db, event_id=event.id)
    commit_inventory(db)
    db.refresh(reg)
    _email_booking_outcome(db, reg, confirmed=False)
    return reg


def join_waitlist(db: Session, *, event_id: int, user: User) -> WaitlistEntry:
    event = db.get(Event, event_id, with_for_update=True, populate_existing=True)
    if event is None:
        raise AppError("Event not found", status_code=404, code="not_found")
    expire_stale_pending_registrations(db, event_id=event.id)
    db.refresh(event)
    now = _utcnow()
    if not _is_registration_open(event, now):
        raise AppError(
            "Event is not accepting waitlist entries", status_code=409, code="conflict"
        )
    _, stock = _ticket_stock(db, event)
    if stock is None:
        raise AppError("Ticket sales are closed", status_code=409, code="conflict")
    if stock > 0:
        raise AppError(
            "Seats are available; register instead of joining waitlist",
            status_code=409,
            code="conflict",
        )
    existing_reg = _active_registration_for_user(db, user.id, event.id)
    if existing_reg:
        raise AppError(
            "User already has an active registration/waitlist status for this event",
            status_code=409,
            code="conflict",
        )
    existing = db.scalar(
        select(WaitlistEntry).where(
            WaitlistEntry.user_id == user.id, WaitlistEntry.event_id == event.id
        )
    )
    if existing:
        if existing.status != WaitlistStatus.WAITING.value:
            existing.status = WaitlistStatus.WAITING.value
            existing.joined_at = now
            existing.notified_at = None
            commit_inventory(db)
            db.refresh(existing)
            return existing
        raise AppError(
            "User is already on the waitlist", status_code=409, code="conflict"
        )
    entry = WaitlistEntry(
        user_id=user.id,
        event_id=event.id,
        status=WaitlistStatus.WAITING.value,
        joined_at=now,
    )
    db.add(entry)
    commit_inventory(db)
    db.refresh(entry)
    return entry


def leave_waitlist(db: Session, *, event_id: int, user: User) -> None:
    db.scalar(select(Event.id).where(Event.id == event_id).with_for_update())
    entry = db.scalar(
        select(WaitlistEntry).where(
            WaitlistEntry.user_id == user.id, WaitlistEntry.event_id == event_id
        )
    )
    if entry is None or entry.status != WaitlistStatus.WAITING.value:
        raise AppError("Waitlist entry not found", status_code=404, code="not_found")
    entry.status = WaitlistStatus.CANCELLED.value
    db.commit()


def list_my_tickets(db: Session, *, user: User) -> list[Ticket]:
    stmt = (
        select(Ticket)
        .join(Registration, Ticket.registration_id == Registration.id)
        .options(
            selectinload(Ticket.registration).selectinload(Registration.event),
            selectinload(Ticket.ticket_type),
        )
        .where(Registration.user_id == user.id)
        .order_by(Ticket.created_at.desc(), Ticket.id.desc())
    )
    return list(db.scalars(stmt).all())


def get_ticket(db: Session, *, ticket_id: int, actor: User) -> Ticket:
    ticket = db.scalar(
        select(Ticket)
        .options(selectinload(Ticket.registration).selectinload(Registration.event))
        .where(Ticket.id == ticket_id)
    )
    if ticket is None:
        raise AppError("Ticket not found", status_code=404, code="not_found")
    reg = ticket.registration
    if actor.role == UserRole.ADMIN.value or reg.user_id == actor.id:
        return ticket
    if actor.role == UserRole.ORGANIZER.value and reg.event.organizer_id == actor.id:
        return ticket
    raise AppError("Insufficient permissions", status_code=403, code="forbidden")


def list_event_registrations(
    db: Session, *, event: Event, actor: User
) -> list[Registration]:
    _assert_can_manage_event(event, actor)
    stmt = (
        select(Registration)
        .options(selectinload(Registration.tickets))
        .where(Registration.event_id == event.id)
        .order_by(Registration.created_at.desc(), Registration.id.desc())
    )
    return list(db.scalars(stmt).all())


def list_event_tickets(db: Session, *, event: Event, actor: User) -> list[Ticket]:
    _assert_can_manage_event(event, actor)
    stmt = (
        select(Ticket)
        .join(Registration, Ticket.registration_id == Registration.id)
        .where(Registration.event_id == event.id)
        .order_by(Ticket.created_at.desc(), Ticket.id.desc())
    )
    return list(db.scalars(stmt).all())


def list_admin_payments(
    db: Session,
    *,
    search: str | None = None,
    status_filter: str | None = None,
    event_id: int | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """Admin-only, globally paginated paid-registration records.

    Demo payments are paid registrations (total_amount > 0) — there is no
    separate payments ledger in the live flow. ``revenue_total`` sums
    CONFIRMED records within the active filters.
    """
    from app.models.event import Event as _Event
    from app.models.user import User as _User

    statement = (
        select(Registration, _Event.title, _User.email)
        .join(_Event, Registration.event_id == _Event.id)
        .join(_User, Registration.user_id == _User.id)
        .where(Registration.total_amount > 0)
    )
    if event_id is not None:
        statement = statement.where(Registration.event_id == event_id)
    if status_filter:
        statement = statement.where(Registration.status == status_filter)
    if date_from is not None:
        statement = statement.where(Registration.registered_at >= date_from)
    if date_to is not None:
        statement = statement.where(Registration.registered_at <= date_to)
    if search:
        like = f"%{search}%"
        statement = statement.where(
            Registration.registration_number.ilike(like)
            | _Event.title.ilike(like)
            | _User.email.ilike(like)
        )

    total = db.scalar(select(func.count()).select_from(statement.subquery())) or 0

    revenue_statement = select(func.coalesce(func.sum(Registration.total_amount), 0))
    revenue_conditions = [Registration.total_amount > 0]
    if event_id is not None:
        revenue_conditions.append(Registration.event_id == event_id)
    # Revenue always counts CONFIRMED records only. When the caller also
    # filters by a non-confirmed status the two conditions contradict and
    # the sum is correctly zero.
    revenue_conditions.append(Registration.status == RegistrationStatus.CONFIRMED.value)
    if status_filter:
        revenue_conditions.append(Registration.status == status_filter)
    if date_from is not None:
        revenue_conditions.append(Registration.registered_at >= date_from)
    if date_to is not None:
        revenue_conditions.append(Registration.registered_at <= date_to)
    if search:
        like = f"%{search}%"
        revenue_statement = revenue_statement.join(
            _Event, Registration.event_id == _Event.id
        ).join(_User, Registration.user_id == _User.id)
        revenue_conditions.append(
            Registration.registration_number.ilike(like)
            | _Event.title.ilike(like)
            | _User.email.ilike(like)
        )
    revenue_total = db.scalar(revenue_statement.where(*revenue_conditions)) or Decimal(
        "0"
    )

    rows = db.execute(
        statement.order_by(Registration.registered_at.desc(), Registration.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    items = [
        {
            "id": reg.id,
            "registration_number": reg.registration_number,
            "status": reg.status,
            "quantity": reg.quantity,
            "total_amount": reg.total_amount,
            "registered_at": reg.registered_at,
            "event_id": reg.event_id,
            "event_title": event_title,
            "user_id": reg.user_id,
            "user_email": user_email,
        }
        for reg, event_title, user_email in rows
    ]
    pages = -(-int(total) // page_size) if total else 0
    return {
        "items": items,
        "total": int(total),
        "page": page,
        "page_size": page_size,
        "pages": pages,
        "revenue_total": Decimal(revenue_total),
    }
