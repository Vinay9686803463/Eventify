from fastapi import APIRouter, Query
from fastapi.responses import PlainTextResponse, Response

from app.core.api_responses import (
    BAD_REQUEST,
    CONFLICT,
    FORBIDDEN,
    NOT_FOUND,
    UNAUTHORIZED,
    merge,
)
from app.core.dependencies import CurrentUser, DatabaseSession
from app.schemas.attendance import TicketQRResponse
from app.schemas.registration import MyTicketResponse, TicketResponse
from app.services import attendance_service
from app.services.qr_service import qr_png_bytes, qr_svg_text
from app.services.registration_service import get_ticket, list_my_tickets

router = APIRouter(prefix="/tickets", tags=["Tickets"])


@router.get("/me", response_model=list[MyTicketResponse], summary="List my tickets")
def my_tickets_endpoint(db: DatabaseSession, user: CurrentUser):
    return list_my_tickets(db, user=user)


@router.get(
    "/{ticket_id}",
    response_model=TicketResponse,
    summary="Get a ticket",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND),
)
def get_ticket_endpoint(ticket_id: int, db: DatabaseSession, user: CurrentUser):
    return get_ticket(db, ticket_id=ticket_id, actor=user)


@router.get(
    "/{ticket_id}/qr",
    response_model=TicketQRResponse,
    summary="Get ticket QR token",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT),
)
def get_ticket_qr(ticket_id: int, db: DatabaseSession, user: CurrentUser):
    return attendance_service.get_ticket_qr(db, ticket_id=ticket_id, actor=user)


@router.get(
    "/{ticket_id}/download",
    summary="Download ticket QR code",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND, BAD_REQUEST, CONFLICT),
)
def download_ticket_qr(
    ticket_id: int,
    db: DatabaseSession,
    user: CurrentUser,
    format: str = Query("png", pattern="^(png|svg)$"),
):
    data = attendance_service.get_ticket_qr(db, ticket_id=ticket_id, actor=user)
    token = data["qr_token"]
    if format == "svg":
        return PlainTextResponse(
            qr_svg_text(token),
            media_type="image/svg+xml",
            headers={
                "Content-Disposition": f'attachment; filename="ticket-{ticket_id}.svg"'
            },
        )
    return Response(
        content=qr_png_bytes(token),
        media_type="image/png",
        headers={
            "Content-Disposition": f'attachment; filename="ticket-{ticket_id}.png"'
        },
    )
