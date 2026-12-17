from __future__ import annotations

import csv
import io
from datetime import UTC, datetime, timedelta

from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.models.attendance import TicketCheckIn
from app.models.event import Event, EventStatus
from app.models.registration import Registration, RegistrationStatus
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User, UserRole
from app.services.qr_service import QRTokenError, decode_qr_token


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _ensure_aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _event_or_404(db: Session, event_id: int, *, admitting: bool = False) -> Event:
    # Concurrent admissions share an event lock, while a cancellation waits
    # for them to commit. Individual tickets are still locked exclusively.
    event = db.get(
        Event,
        event_id,
        with_for_update={"read": True} if admitting else None,
        populate_existing=admitting,
    )
    if event is None:
        raise AppError("Event not found", status_code=404, code="not_found")
    event.start_time = _ensure_aware(event.start_time)
    event.end_time = _ensure_aware(event.end_time)
    return event


def _assert_can_manage_event(event: Event, actor: User) -> None:
    if actor.role == UserRole.ADMIN.value:
        return
    if actor.role == UserRole.ORGANIZER.value and event.organizer_id == actor.id:
        return
    raise AppError("Insufficient permissions", status_code=403, code="forbidden")


def _ensure_event_active(event: Event) -> None:
    if event.status == EventStatus.CANCELLED.value:
        raise AppError("Event is cancelled", status_code=409, code="conflict")
    if event.status != EventStatus.PUBLISHED.value or not event.is_active:
        raise AppError("Event is not active", status_code=409, code="conflict")


def _ensure_checkin_open(event: Event, now: datetime) -> None:
    _ensure_event_active(event)
    start = _ensure_aware(event.start_time)
    end = _ensure_aware(event.end_time)
    if start is None or end is None:
        return
    earliest = start - timedelta(minutes=settings.qr_checkin_early_minutes)
    latest = end + timedelta(minutes=settings.qr_checkin_late_minutes)
    if now < earliest or now > latest:
        raise AppError(
            "Event is not within the check-in window",
            status_code=409,
            code="conflict",
        )


def _already_checked_in() -> AppError:
    return AppError(
        "Ticket already checked in", status_code=409, code="already_checked_in"
    )


def _get_ticket_for_qr(db: Session, ticket_id: int) -> Ticket:
    ticket = db.scalar(
        select(Ticket)
        .options(
            selectinload(Ticket.registration).selectinload(Registration.event),
            selectinload(Ticket.registration).selectinload(Registration.user),
        )
        .where(Ticket.id == ticket_id)
    )
    if ticket is None:
        raise AppError("Ticket not found", status_code=404, code="not_found")
    return ticket


def _assert_ticket_owner_or_manager(ticket: Ticket, actor: User) -> None:
    reg = ticket.registration
    if actor.role == UserRole.ADMIN.value or reg.user_id == actor.id:
        return
    if actor.role == UserRole.ORGANIZER.value and reg.event.organizer_id == actor.id:
        return
    raise AppError("Insufficient permissions", status_code=403, code="forbidden")


def get_ticket_qr(db: Session, *, ticket_id: int, actor: User) -> dict:
    ticket = _get_ticket_for_qr(db, ticket_id)
    reg = ticket.registration
    if not (actor.role == UserRole.ADMIN.value or reg.user_id == actor.id):
        raise AppError("Insufficient permissions", status_code=403, code="forbidden")
    _ensure_event_active(reg.event)
    if reg.status != RegistrationStatus.CONFIRMED.value:
        raise AppError(
            "Ticket is not available for an unconfirmed registration",
            status_code=409,
            code="conflict",
        )
    if ticket.status != TicketStatus.ISSUED.value:
        raise AppError(
            "Ticket is not eligible for QR generation", status_code=409, code="conflict"
        )
    from app.services.qr_service import build_qr_payload, encode_qr_token

    payload = build_qr_payload(
        ticket_id=ticket.id,
        event_id=reg.event_id,
        registration_number=reg.registration_number,
    )
    token = encode_qr_token(payload)
    return {
        "ticket_id": ticket.id,
        "event_id": reg.event_id,
        "ticket_number": ticket.ticket_number,
        "qr_token": token,
    }


def verify_ticket_qr(db: Session, *, event_id: int, token: str, actor: User) -> dict:
    event = _event_or_404(db, event_id)
    _assert_can_manage_event(event, actor)
    try:
        payload = decode_qr_token(token)
    except QRTokenError as exc:
        raise AppError(
            "Invalid or tampered QR code", status_code=400, code="invalid_qr"
        ) from exc

    if int(payload["eid"]) != event_id:
        raise AppError(
            "QR code does not belong to this event", status_code=409, code="conflict"
        )

    ticket = _get_ticket_for_qr(db, int(payload["tid"]))
    reg = ticket.registration
    if reg.event_id != event_id or reg.registration_number != payload["rn"]:
        raise AppError(
            "QR code does not match ticket record", status_code=409, code="conflict"
        )
    _ensure_event_active(event)
    if reg.status != RegistrationStatus.CONFIRMED.value:
        raise AppError(
            "Registration is not confirmed", status_code=409, code="conflict"
        )
    if ticket.status == TicketStatus.VOID.value:
        raise AppError("Ticket has been cancelled", status_code=409, code="conflict")

    already_checked_in = (
        db.scalar(select(TicketCheckIn.id).where(TicketCheckIn.ticket_id == ticket.id))
        is not None
    )
    return {
        "valid": ticket.status == TicketStatus.ISSUED.value and not already_checked_in,
        "ticket_id": ticket.id,
        "ticket_number": ticket.ticket_number,
        "event_id": event_id,
        "registration_id": reg.id,
        "registration_status": reg.status,
        "ticket_status": ticket.status,
        "already_checked_in": already_checked_in
        or ticket.status == TicketStatus.CHECKED_IN.value,
    }


def check_in_ticket(
    db: Session, *, event_id: int, token: str, actor: User, method: str = "qr"
) -> dict:
    event = _event_or_404(db, event_id, admitting=True)
    _assert_can_manage_event(event, actor)
    try:
        payload = decode_qr_token(token)
    except QRTokenError as exc:
        raise AppError(
            "Invalid or tampered QR code", status_code=400, code="invalid_qr"
        ) from exc

    if int(payload["eid"]) != event_id:
        raise AppError(
            "QR code does not belong to this event", status_code=409, code="conflict"
        )

    now = _utcnow()
    _ensure_checkin_open(event, now)

    # lock ticket row for atomic check-in
    ticket = db.scalar(
        select(Ticket)
        .options(selectinload(Ticket.registration))
        .where(Ticket.id == int(payload["tid"]))
        .with_for_update()
    )
    if ticket is None:
        raise AppError("Ticket not found", status_code=404, code="not_found")
    reg = ticket.registration
    if reg.event_id != event_id or reg.registration_number != payload["rn"]:
        raise AppError(
            "QR code does not match ticket record", status_code=409, code="conflict"
        )
    if reg.status != RegistrationStatus.CONFIRMED.value:
        raise AppError(
            "Registration is not confirmed", status_code=409, code="conflict"
        )
    if ticket.status == TicketStatus.VOID.value:
        raise AppError("Ticket has been cancelled", status_code=409, code="conflict")
    if ticket.status == TicketStatus.CHECKED_IN.value:
        raise _already_checked_in()

    ticket.status = TicketStatus.CHECKED_IN.value
    ticket.checked_in_at = now
    audit = TicketCheckIn(
        ticket_id=ticket.id,
        event_id=event_id,
        registration_id=reg.id,
        checked_in_by=actor.id,
        check_in_method=method,
        status="checked_in",
        checked_in_at=now,
    )
    db.add(audit)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise _already_checked_in() from exc
    db.refresh(ticket)
    db.refresh(audit)
    return {
        "message": "Check-in successful",
        "ticket_id": ticket.id,
        "ticket_number": ticket.ticket_number,
        "event_id": event_id,
        "checked_in_at": audit.checked_in_at,
        "checked_in_by": actor.id,
        "method": method,
    }


def manual_check_in(db: Session, *, event_id: int, ticket_id: int, actor: User) -> dict:
    event = _event_or_404(db, event_id, admitting=True)
    _assert_can_manage_event(event, actor)
    now = _utcnow()
    _ensure_checkin_open(event, now)
    # build a direct check-in without QR token
    ticket = db.scalar(
        select(Ticket)
        .options(selectinload(Ticket.registration))
        .where(Ticket.id == ticket_id)
        .with_for_update()
    )
    if ticket is None:
        raise AppError("Ticket not found", status_code=404, code="not_found")
    reg = ticket.registration
    if reg.event_id != event_id:
        raise AppError(
            "Ticket does not belong to this event", status_code=409, code="conflict"
        )
    if reg.status != RegistrationStatus.CONFIRMED.value:
        raise AppError(
            "Registration is not confirmed", status_code=409, code="conflict"
        )
    if ticket.status == TicketStatus.VOID.value:
        raise AppError("Ticket has been cancelled", status_code=409, code="conflict")
    if ticket.status == TicketStatus.CHECKED_IN.value:
        raise _already_checked_in()
    ticket.status = TicketStatus.CHECKED_IN.value
    ticket.checked_in_at = now
    audit = TicketCheckIn(
        ticket_id=ticket.id,
        event_id=event_id,
        registration_id=reg.id,
        checked_in_by=actor.id,
        check_in_method="manual",
        status="checked_in",
        checked_in_at=now,
    )
    db.add(audit)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise _already_checked_in() from exc
    return {
        "message": "Manual check-in successful",
        "ticket_id": ticket.id,
        "ticket_number": ticket.ticket_number,
        "event_id": event_id,
        "checked_in_at": audit.checked_in_at,
        "checked_in_by": actor.id,
        "method": "manual",
    }


def list_attendance(db: Session, *, event_id: int, actor: User) -> list[dict]:
    event = _event_or_404(db, event_id)
    _assert_can_manage_event(event, actor)
    rows = db.execute(
        select(TicketCheckIn, Ticket, Registration)
        .join(Ticket, Ticket.id == TicketCheckIn.ticket_id)
        .join(Registration, Registration.id == TicketCheckIn.registration_id)
        .where(TicketCheckIn.event_id == event_id)
        .order_by(TicketCheckIn.checked_in_at.desc(), TicketCheckIn.id.desc())
    ).all()
    result = []
    for checkin, ticket, reg in rows:
        result.append(
            {
                "ticket_id": ticket.id,
                "ticket_number": ticket.ticket_number,
                "registration_id": reg.id,
                "registration_number": reg.registration_number,
                "checked_in_at": checkin.checked_in_at,
                "checked_in_by": checkin.checked_in_by,
                "method": checkin.check_in_method,
                "ticket_status": ticket.status,
            }
        )
    return result


def attendance_summary(db: Session, *, event_id: int, actor: User) -> dict:
    event = _event_or_404(db, event_id)
    _assert_can_manage_event(event, actor)

    total_confirmed = int(
        db.scalar(
            select(func.count(Registration.id)).where(
                Registration.event_id == event_id,
                Registration.status == RegistrationStatus.CONFIRMED.value,
            )
        )
        or 0
    )
    total_issued = int(
        db.scalar(
            select(func.count(Ticket.id))
            .join(Registration, Ticket.registration_id == Registration.id)
            .where(
                Registration.event_id == event_id,
                Ticket.status != TicketStatus.VOID.value,
            )
        )
        or 0
    )
    total_checked_in = int(
        db.scalar(
            select(func.count(TicketCheckIn.id)).where(
                TicketCheckIn.event_id == event_id
            )
        )
        or 0
    )
    cancelled_tickets = int(
        db.scalar(
            select(func.count(Ticket.id))
            .join(Registration, Ticket.registration_id == Registration.id)
            .where(
                Registration.event_id == event_id,
                Ticket.status == TicketStatus.VOID.value,
            )
        )
        or 0
    )
    remaining = max(total_issued - total_checked_in, 0)
    attendance_pct = (total_checked_in / total_issued * 100) if total_issued else 0.0
    now = _utcnow()
    end = _ensure_aware(event.end_time)
    no_shows = max(total_issued - total_checked_in, 0) if end and now > end else 0

    by_type_rows = db.execute(
        select(
            func.coalesce(Registration.ticket_type_id, 0),
            func.count(Ticket.id),
            func.sum(
                case((Ticket.status == TicketStatus.CHECKED_IN.value, 1), else_=0)
            ),
        )
        .join(Registration, Ticket.registration_id == Registration.id)
        .where(
            Registration.event_id == event_id, Ticket.status != TicketStatus.VOID.value
        )
        .group_by(Registration.ticket_type_id)
    ).all()
    by_ticket_type = [
        {
            "ticket_type_id": (row[0] or None),
            "issued": int(row[1] or 0),
            "checked_in": int(row[2] or 0),
        }
        for row in by_type_rows
    ]

    return {
        "event_id": event_id,
        "total_confirmed_registrations": total_confirmed,
        "total_issued_tickets": total_issued,
        "total_checked_in": total_checked_in,
        "remaining_eligible_tickets": remaining,
        "attendance_percentage": round(attendance_pct, 2),
        "cancelled_tickets": cancelled_tickets,
        "no_show_count": no_shows,
        "by_ticket_type": by_ticket_type,
    }


def _csv_safe(value: object) -> str:
    text = "" if value is None else str(value)
    if text.startswith(("=", "+", "-", "@", "\t")):
        return f"'{text}"
    return text


def export_attendance_csv(db: Session, *, event_id: int, actor: User) -> str:
    rows = list_attendance(db, event_id=event_id, actor=actor)
    output = io.StringIO()
    writer = csv.DictWriter(
        output,
        fieldnames=[
            "ticket_id",
            "ticket_number",
            "registration_id",
            "registration_number",
            "checked_in_at",
            "checked_in_by",
            "method",
            "ticket_status",
        ],
    )
    writer.writeheader()
    for row in rows:
        writer.writerow({k: _csv_safe(v) for k, v in row.items()})
    return output.getvalue()
