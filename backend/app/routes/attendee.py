"""Attendee dashboard routes.

The dashboard summary endpoint consolidates the statistics and recent records
the attendee overview needs into a single authenticated request, replacing the
previous pattern of five separate dashboard fetches (registrations, tickets,
recommended events, favorites, notifications).
"""

from fastapi import APIRouter

from app.core.dependencies import CurrentUser, DatabaseSession
from app.services.user_features_service import get_dashboard_summary

router = APIRouter(tags=["Attendee Dashboard"])


@router.get(
    "/attendee/dashboard",
    summary="Attendee dashboard summary",
    description=(
        "Returns dashboard statistics and limited recent records for the "
        "signed-in attendee in one request. All reads are scoped to the "
        "caller's user id and use aggregate/eager-loaded queries."
    ),
)
def attendee_dashboard(db: DatabaseSession, user: CurrentUser):
    return get_dashboard_summary(db, user=user)
