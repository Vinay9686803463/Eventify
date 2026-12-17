"""Event reviews: eligible attendees only, one review per user per event."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import AppError
from app.models.event import Event, EventStatus
from app.models.registration import Registration, RegistrationStatus
from app.models.review import Review
from app.models.user import User, UserRole
from app.services.common import commit


def _event_or_404(db: Session, event_id: int) -> Event:
    event = db.get(Event, event_id)
    if not event or not event.is_active or event.status != EventStatus.PUBLISHED.value:
        raise AppError("Event not found", status_code=404, code="not_found")
    return event


def _payload(review: Review) -> dict:
    user = review.user
    return {
        "id": review.id,
        "user_id": review.user_id,
        "event_id": review.event_id,
        "rating": review.rating,
        "comment": review.comment,
        "created_at": review.created_at,
        "user_name": user.full_name if user else None,
    }


def list_reviews(db: Session, *, event_id: int) -> list[dict]:
    _event_or_404(db, event_id)
    reviews = list(
        db.scalars(
            select(Review)
            .options(joinedload(Review.user).load_only(User.full_name))
            .where(Review.event_id == event_id)
            .order_by(Review.created_at.desc(), Review.id.desc())
        )
    )
    return [_payload(review) for review in reviews]


def review_summary(db: Session, *, event_id: int) -> dict:
    _event_or_404(db, event_id)
    count, average = db.execute(
        select(func.count(Review.id), func.avg(Review.rating)).where(
            Review.event_id == event_id
        )
    ).one()
    return {
        "event_id": event_id,
        "review_count": int(count or 0),
        "average_rating": round(float(average), 2) if average is not None else None,
    }


def create_review(db: Session, *, event_id: int, user: User, data) -> dict:
    _event_or_404(db, event_id)

    confirmed = db.scalar(
        select(Registration.id).where(
            Registration.user_id == user.id,
            Registration.event_id == event_id,
            Registration.status == RegistrationStatus.CONFIRMED.value,
        )
    )
    if confirmed is None:
        raise AppError(
            "Only attendees with a confirmed booking can review this event",
            status_code=403,
            code="forbidden",
        )

    existing = db.scalar(
        select(Review).where(Review.user_id == user.id, Review.event_id == event_id)
    )
    if existing is not None:
        raise AppError(
            "You have already reviewed this event",
            status_code=409,
            code="conflict",
        )

    review = Review(
        user_id=user.id,
        event_id=event_id,
        rating=data.rating,
        comment=data.comment,
    )
    db.add(review)
    commit(db, conflict_message="You have already reviewed this event")
    db.refresh(review)
    return _payload(review)


def _review_or_404(db: Session, event_id: int, review_id: int) -> Review:
    review = db.get(Review, review_id)
    if review is None or review.event_id != event_id:
        raise AppError("Review not found", status_code=404, code="not_found")
    return review


def update_review(
    db: Session, *, event_id: int, review_id: int, actor: User, data
) -> dict:
    review = _review_or_404(db, event_id, review_id)
    if review.user_id != actor.id:
        raise AppError("Insufficient permissions", status_code=403, code="forbidden")
    if data.rating is not None:
        review.rating = data.rating
    if data.comment is not None:
        review.comment = data.comment
    db.commit()
    db.refresh(review)
    return _payload(review)


def delete_review(db: Session, *, event_id: int, review_id: int, actor: User) -> None:
    review = _review_or_404(db, event_id, review_id)
    if review.user_id != actor.id and actor.role != UserRole.ADMIN.value:
        raise AppError("Insufficient permissions", status_code=403, code="forbidden")
    db.delete(review)
    db.commit()
