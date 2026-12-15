from fastapi import APIRouter

from app.core.api_responses import CONFLICT, FORBIDDEN, NOT_FOUND, merge
from app.core.dependencies import CurrentUser, DatabaseSession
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


@router.get("/me", response_model=list[RegistrationWithTicketsResponse])
def my_registrations_endpoint(db: DatabaseSession, user: CurrentUser):
    return list_my_registrations(db, user=user)


@router.get("/{registration_id}", response_model=RegistrationWithTicketsResponse)
def get_registration_endpoint(
    registration_id: int, db: DatabaseSession, user: CurrentUser
):
    return get_registration(db, registration_id=registration_id, actor=user)


@router.post(
    "/{registration_id}/cancel", response_model=RegistrationWithTicketsResponse
)
def cancel_registration_endpoint(
    registration_id: int, db: DatabaseSession, user: CurrentUser
):
    return cancel_registration(db, registration_id=registration_id, actor=user)


@router.post(
    "/{registration_id}/payment-demo",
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
