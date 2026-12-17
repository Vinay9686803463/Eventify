from fastapi import APIRouter, Depends, Response, status

from app.core.api_responses import NOT_FOUND, merge
from app.core.dependencies import CurrentUser, DatabaseSession
from app.core.rate_limit import rate_limit_api
from app.schemas.favorites import FavoriteResponse, NotificationResponse
from app.services import user_features_service

router = APIRouter(tags=["Favorites"])


@router.get(
    "/favorites/me",
    response_model=list[FavoriteResponse],
    summary="List my favorite events",
)
def my_favorites(db: DatabaseSession, user: CurrentUser):
    return user_features_service.list_favorites(db, user=user)


@router.post(
    "/favorites/{event_id}",
    response_model=FavoriteResponse,
    summary="Save an event as favorite (idempotent)",
    responses=merge(NOT_FOUND),
    dependencies=[Depends(rate_limit_api)],
)
def add_favorite(event_id: int, db: DatabaseSession, user: CurrentUser):
    return user_features_service.add_favorite(db, user=user, event_id=event_id)


@router.delete(
    "/favorites/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an event from favorites (idempotent)",
    dependencies=[Depends(rate_limit_api)],
)
def remove_favorite(event_id: int, db: DatabaseSession, user: CurrentUser):
    user_features_service.remove_favorite(db, user=user, event_id=event_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


notifications_router = APIRouter(prefix="/notifications", tags=["Notifications"])


@notifications_router.get(
    "/me",
    response_model=list[NotificationResponse],
    summary="List my notifications",
)
def my_notifications(db: DatabaseSession, user: CurrentUser):
    return user_features_service.list_notifications(db, user=user)


@notifications_router.post(
    "/read-all",
    summary="Mark all my notifications as read",
    dependencies=[Depends(rate_limit_api)],
)
def read_all_notifications(db: DatabaseSession, user: CurrentUser):
    count = user_features_service.mark_all_notifications_read(db, user=user)
    return {"message": "All notifications marked as read", "updated": count}


@notifications_router.post(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    summary="Mark one notification as read",
    responses=merge(NOT_FOUND),
    dependencies=[Depends(rate_limit_api)],
)
def read_notification(notification_id: int, db: DatabaseSession, user: CurrentUser):
    return user_features_service.mark_notification_read(
        db, user=user, notification_id=notification_id
    )
