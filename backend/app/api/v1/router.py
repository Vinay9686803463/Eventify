from fastapi import APIRouter

from app.api.v1.health import router as health_router
from app.routes.admin import router as admin_router
from app.routes.attendance import router as attendance_router
from app.routes.attendee import router as attendee_router
from app.routes.auth import router as auth_router
from app.routes.categories import router as categories_router
from app.routes.events import router as events_router
from app.routes.favorites import notifications_router
from app.routes.favorites import router as favorites_router
from app.routes.organizer import router as organizer_router
from app.routes.registrations import router as registrations_router
from app.routes.reviews import router as reviews_router
from app.routes.tickets import router as tickets_router
from app.routes.venues import router as venues_router

api_router = APIRouter()

api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(categories_router)
api_router.include_router(venues_router)
api_router.include_router(events_router)
api_router.include_router(registrations_router)
api_router.include_router(tickets_router)
api_router.include_router(organizer_router)
api_router.include_router(attendance_router)
api_router.include_router(attendee_router)
api_router.include_router(favorites_router)
api_router.include_router(notifications_router)
api_router.include_router(admin_router)
api_router.include_router(reviews_router)

__all__ = ["api_router"]
