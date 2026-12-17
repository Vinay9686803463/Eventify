from fastapi import APIRouter, Depends, Response, status

from app.core.api_responses import (
    CONFLICT,
    FORBIDDEN,
    NOT_FOUND,
    UNAUTHORIZED,
    VALIDATION,
    merge,
)
from app.core.dependencies import CurrentUser, DatabaseSession, OptionalUser
from app.core.rate_limit import rate_limit_api
from app.schemas.reviews import ReviewCreate, ReviewResponse, ReviewUpdate
from app.services import review_service

router = APIRouter(prefix="/events/{event_id}/reviews", tags=["Reviews"])


@router.get(
    "",
    response_model=list[ReviewResponse],
    summary="List reviews for an event",
    responses=merge(NOT_FOUND),
)
def list_event_reviews(event_id: int, db: DatabaseSession, user: OptionalUser):
    return review_service.list_reviews(db, event_id=event_id)


@router.get(
    "/summary",
    summary="Review count and average rating for an event",
    responses=merge(NOT_FOUND),
)
def event_review_summary(event_id: int, db: DatabaseSession, user: OptionalUser):
    return review_service.review_summary(db, event_id=event_id)


@router.post(
    "",
    response_model=ReviewResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Review an event (confirmed attendees only)",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, VALIDATION),
    dependencies=[Depends(rate_limit_api)],
)
def create_event_review(
    event_id: int, data: ReviewCreate, db: DatabaseSession, user: CurrentUser
):
    return review_service.create_review(db, event_id=event_id, user=user, data=data)


@router.patch(
    "/{review_id}",
    response_model=ReviewResponse,
    summary="Edit my review",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND, VALIDATION),
    dependencies=[Depends(rate_limit_api)],
)
def update_event_review(
    event_id: int,
    review_id: int,
    data: ReviewUpdate,
    db: DatabaseSession,
    user: CurrentUser,
):
    return review_service.update_review(
        db, event_id=event_id, review_id=review_id, actor=user, data=data
    )


@router.delete(
    "/{review_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete my review (admins may delete any review)",
    responses=merge(UNAUTHORIZED, FORBIDDEN, NOT_FOUND),
    dependencies=[Depends(rate_limit_api)],
)
def delete_event_review(
    event_id: int, review_id: int, db: DatabaseSession, user: CurrentUser
):
    review_service.delete_review(db, event_id=event_id, review_id=review_id, actor=user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
