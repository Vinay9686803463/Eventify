from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query

from app.core.api_responses import FORBIDDEN, UNAUTHORIZED, VALIDATION, merge
from app.core.dependencies import AdminUser, DatabaseSession
from app.schemas.pagination import PaginationParams
from app.schemas.registration import AdminPaymentsPage
from app.services.registration_service import list_admin_payments

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get(
    "/payments",
    response_model=AdminPaymentsPage,
    summary="List demo payment records (admin only)",
    description=(
        "Globally paginated paid registrations (total_amount > 0) across "
        "all events. Registration-based ticketing is the system of record; "
        "there is no separate payments ledger. revenue_total sums confirmed "
        "records within the active filters."
    ),
    responses=merge(UNAUTHORIZED, FORBIDDEN, VALIDATION),
)
def admin_payments(
    db: DatabaseSession,
    user: AdminUser,
    pagination: Annotated[PaginationParams, Query()],
    search: str | None = None,
    status: str | None = None,
    event_id: int | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
):
    return list_admin_payments(
        db,
        search=search,
        status_filter=status,
        event_id=event_id,
        date_from=date_from,
        date_to=date_to,
        page=pagination.page,
        page_size=pagination.page_size,
    )
