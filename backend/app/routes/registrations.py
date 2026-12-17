from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse

from app.core.api_responses import CONFLICT, FORBIDDEN, NOT_FOUND, merge
from app.core.dependencies import CurrentUser, DatabaseSession
from app.core.rate_limit import rate_limit_api
from app.models.event import Event
from app.schemas.registration import (
    DemoPaymentRequest,
    RegistrationWithTicketsResponse,
)
from app.services.registration_service import (
    cancel_registration,
    get_registration,
    list_my_registrations,
    pay_demo_registration,
)

router = APIRouter(prefix="/registrations", tags=["Registrations"])


def _enrich_registration(reg, db):
    """Attach event summary fields (no N+1: event is eager-loaded)."""
    event = getattr(reg, "event", None)
    if event is None:
        event = db.get(Event, reg.event_id)
    location = None
    if event is not None:
        venue = getattr(event, "venue", None)
        if venue is not None:
            parts = [
                p
                for p in [getattr(venue, "name", None), getattr(venue, "city", None)]
                if p
            ]
            location = ", ".join(parts) if parts else None
        location = location or getattr(event, "location", None)
    return {
        "id": reg.id,
        "user_id": reg.user_id,
        "event_id": reg.event_id,
        "ticket_type_id": reg.ticket_type_id,
        "registration_number": reg.registration_number,
        "status": reg.status,
        "quantity": reg.quantity,
        "total_amount": reg.total_amount,
        "registered_at": reg.registered_at,
        "cancelled_at": reg.cancelled_at,
        "expires_at": reg.expires_at,
        "created_at": reg.created_at,
        "updated_at": reg.updated_at,
        "tickets": reg.tickets,
        "event_title": getattr(event, "title", None) if event else None,
        "event_status": event.status if event else None,
        "event_start_time": getattr(event, "start_datetime", None) if event else None,
        "event_end_time": getattr(event, "end_datetime", None) if event else None,
        "event_location": location,
    }


@router.get("/me", response_model=list[RegistrationWithTicketsResponse])
def my_registrations_endpoint(db: DatabaseSession, user: CurrentUser):
    regs = list_my_registrations(db, user=user)
    return [_enrich_registration(r, db) for r in regs]


@router.get("/{registration_id}", response_model=RegistrationWithTicketsResponse)
def get_registration_endpoint(
    registration_id: int, db: DatabaseSession, user: CurrentUser
):
    reg = get_registration(db, registration_id=registration_id, actor=user)
    return _enrich_registration(reg, db)


@router.post(
    "/{registration_id}/cancel",
    response_model=RegistrationWithTicketsResponse,
    dependencies=[Depends(rate_limit_api)],
)
def cancel_registration_endpoint(
    registration_id: int, db: DatabaseSession, user: CurrentUser
):
    return cancel_registration(db, registration_id=registration_id, actor=user)


@router.post(
    "/{registration_id}/payment-demo",
    dependencies=[Depends(rate_limit_api)],
    response_model=RegistrationWithTicketsResponse,
    summary="Submit a simulated (demo) payment outcome",
    description=(
        "Demo checkout only — no real payment data is collected. "
        "'success' confirms the pending booking and issues tickets "
        "exactly once (idempotent); 'failed'/'cancelled' cancels it "
        "and releases reserved inventory. Only the booking owner or "
        "an administrator may submit an outcome."
    ),
    responses=merge(FORBIDDEN, NOT_FOUND, CONFLICT),
)
def demo_payment_endpoint(
    registration_id: int,
    data: DemoPaymentRequest,
    db: DatabaseSession,
    user: CurrentUser,
):
    return pay_demo_registration(
        db,
        registration_id=registration_id,
        actor=user,
        outcome=data.outcome,
    )


@router.get(
    "/{registration_id}/receipt",
    summary="Download demo booking receipt (text)",
    description=(
        "Clearly labeled simulated-payment receipt. No real payment "
        "credentials are stored or shown. Owner/admin/event organizer "
        "access follows the same rules as registration details."
    ),
)
def booking_receipt(registration_id: int, db: DatabaseSession, user: CurrentUser):
    reg = get_registration(db, registration_id=registration_id, actor=user)
    event = db.get(Event, reg.event_id)
    lines = [
        "EVENTIFY - DEMO BOOKING RECEIPT (SIMULATED PAYMENT)",
        "=" * 52,
        f"Booking reference : {reg.registration_number}",
        f"Event             : {event.title if event else 'Event'}",
        f"Starts            : {event.start_datetime.isoformat() if event else 'TBA'}",
        f"Ends              : {event.end_datetime.isoformat() if event else 'TBA'}",
        f"Tickets           : {reg.quantity}",
        f"Total amount      : {reg.total_amount} {event.currency if event else 'INR'}",
        f"Booking status    : {reg.status}",
        "Payment           : "
        + (
            "Free registration"
            if float(reg.total_amount) == 0
            else "Simulated demo payment - no real charge"
        ),
        "Registered at     : "
        + (reg.registered_at.isoformat() if reg.registered_at else "TBA"),
        "",
        "Tickets (QR codes) are available in My Tickets.",
        "This receipt is for demonstration purposes only.",
    ]
    return PlainTextResponse(
        "\n".join(lines) + "\n",
        headers={
            "Content-Disposition": (
                f'attachment; filename="booking-{reg.registration_number}.txt"'
            )
        },
    )
