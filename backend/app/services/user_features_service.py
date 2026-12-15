"""Favorites and notifications for signed-in users.

Favorites are idempotent (add/remove can be retried safely).
Notifications are read-only for clients except read-state updates;
rows are created by domain flows (registration, check-in, etc.).
"""

from __future__ import annotations

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.models.event import Event
from app.models.favorite import Favorite
from app.models.notification import Notification
from app.models.user import User


def _favorite_payload(db: Session, favorite: Favorite) -> dict:
    event = db.get(Event, favorite.event_id)
    return {
        "id": favorite.id,
        "user_id": favorite.user_id,
        "event_id": favorite.event_id,
        "created_at": favorite.created_at,
        "event_title": event.title if event else None,
        "event_slug": event.slug if event else None,
    }


def list_favorites(db: Session, *, user: User) -> list[dict]:
    favorites = list(
        db.scalars(
            select(Favorite)
            .where(Favorite.user_id == user.id)
            .order_by(Favorite.created_at.desc(), Favorite.id.desc())
        )
    )
    return [_favorite_payload(db, fav) for fav in favorites]


def add_favorite(db: Session, *, user: User, event_id: int) -> dict:
    event = db.get(Event, event_id)
    if event is None:
        raise AppError("Event not found", status_code=404, code="not_found")

    existing = db.scalar(
        select(Favorite).where(
            Favorite.user_id == user.id, Favorite.event_id == event_id
        )
    )
    if existing is not None:
        return _favorite_payload(db, existing)

    favorite = Favorite(user_id=user.id, event_id=event_id)
    db.add(favorite)
    db.commit()
    db.refresh(favorite)
    return _favorite_payload(db, favorite)


def remove_favorite(db: Session, *, user: User, event_id: int) -> None:
    db.execute(
        delete(Favorite).where(
            Favorite.user_id == user.id, Favorite.event_id == event_id
        )
    )
    db.commit()


def list_notifications(db: Session, *, user: User) -> list[Notification]:
    return list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .limit(100)
        )
    )


def mark_notification_read(
    db: Session, *, user: User, notification_id: int
) -> Notification:
    notification = db.get(Notification, notification_id)
    if notification is None or notification.user_id != user.id:
        raise AppError("Notification not found", status_code=404, code="not_found")
    if not notification.is_read:
        notification.is_read = True
        db.commit()
        db.refresh(notification)
    return notification


def mark_all_notifications_read(db: Session, *, user: User) -> int:
    notifications = list(
        db.scalars(
            select(Notification).where(
                Notification.user_id == user.id, Notification.is_read.is_(False)
            )
        )
    )
    for notification in notifications:
        notification.is_read = True
    if notifications:
        db.commit()
    return len(notifications)


def create_notification(
    db: Session,
    *,
    user_id: int,
    type: str,
    title: str,
    message: str,
) -> Notification:
    """Insert one in-app notification (flushed; caller controls commit)."""
    notification = Notification(
        user_id=user_id, type=type, title=title, message=message, is_read=False
    )
    db.add(notification)
    db.flush()
    return notification
