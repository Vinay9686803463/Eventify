from fastapi import APIRouter

from app.core.dependencies import CurrentUser, DatabaseSession
from app.schemas.registration import RegistrationWithTicketsResponse
from app.services.registration_service import (
    cancel_registration,
    get_registration,
    list_my_registrations,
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
