from fastapi import APIRouter

from app.core.dependencies import CurrentUser, DatabaseSession
from app.schemas.registration import TicketResponse
from app.services.registration_service import get_ticket, list_my_tickets

router = APIRouter(prefix="/tickets", tags=["Tickets"])


@router.get("/me", response_model=list[TicketResponse])
def my_tickets_endpoint(db: DatabaseSession, user: CurrentUser):
    return list_my_tickets(db, user=user)


@router.get("/{ticket_id}", response_model=TicketResponse)
def get_ticket_endpoint(ticket_id: int, db: DatabaseSession, user: CurrentUser):
    return get_ticket(db, ticket_id=ticket_id, actor=user)
