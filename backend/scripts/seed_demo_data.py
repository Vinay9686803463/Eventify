"""Idempotent DEMO seed for Eventify (local/dev only).

Creates demo categories, venues, an organizer profile (for an existing organizer/admin
user if present), demo published events, and ticket types.

SAFETY:
- Idempotent: safe to re-run (uses get-or-create by natural keys/slugs).
- Does NOT delete/truncate/drop data.
- Does NOT create or modify user credentials/passwords.
- Demo content only; do not present as real/live events.

Run (only with explicit approval):
    cd backend
    .venv/bin/python -m scripts.seed_demo_data
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.booking import Booking, BookingItem  # noqa: F401 - ensure model registration
from app.models.category import Category
from app.models.event import Event
from app.models.event_image import EventImage  # noqa: F401
from app.models.favorite import Favorite  # noqa: F401
from app.models.notification import Notification  # noqa: F401
from app.models.organizer import Organizer
from app.models.payment import Payment  # noqa: F401
from app.models.registration import TicketType
from app.models.review import Review  # noqa: F401
from app.models.ticket_scan import TicketScan  # noqa: F401
from app.models.user import User
from app.models.venue import Venue


def get_or_create(db, model, where, defaults):
    obj = db.scalar(select(model).where(*where))
    if obj:
        return obj, False
    obj = model(**defaults)
    db.add(obj)
    db.flush()
    return obj, True


def main() -> None:
    db = SessionLocal()
    created = {
        "categories": 0,
        "venues": 0,
        "organizers": 0,
        "events": 0,
        "ticket_types": 0,
    }
    try:
        categories = [
            ("Music", "music", "Concerts, gigs and live music."),
            ("Technology", "technology", "Meetups, conferences and hackathons."),
            ("Business", "business", "Networking and startup events."),
            ("Sports", "sports", "Matches and fitness events."),
            ("Workshops", "workshops", "Hands-on learning sessions."),
        ]
        cat_map = {}
        for name, slug, desc in categories:
            obj, was_created = get_or_create(
                db,
                Category,
                [Category.slug == slug],
                {
                    "name": name,
                    "slug": slug,
                    "description": desc,
                    "is_active": True,
                },
            )
            cat_map[slug] = obj
            created["categories"] += int(was_created)

        venues = [
            (
                "Eventify Demo Hall",
                "100 Demo Street",
                "Bengaluru",
                "Karnataka",
                "India",
                "560001",
                500,
            ),
            (
                "Tech Park Auditorium",
                "2 Innovation Road",
                "Bengaluru",
                "Karnataka",
                "India",
                "560002",
                1200,
            ),
        ]
        venue_map = {}
        for name, addr, city, state, country, postal, cap in venues:
            obj, was_created = get_or_create(
                db,
                Venue,
                [Venue.name == name],
                {
                    "name": name,
                    "address": addr,
                    "city": city,
                    "state": state,
                    "country": country,
                    "postal_code": postal,
                    "capacity": cap,
                    "description": "DEMO venue for Eventify local testing.",
                    "is_active": True,
                },
            )
            venue_map[name] = obj
            created["venues"] += int(was_created)

        organizer_user = db.scalar(
            select(User).where(User.role.in_(["organizer", "admin"])).order_by(User.id)
        )
        organizer_profile = None
        if organizer_user:
            organizer_profile, was_created = get_or_create(
                db,
                Organizer,
                [Organizer.user_id == organizer_user.id],
                {
                    "user_id": organizer_user.id,
                    "organization_name": "Eventify Demo Organizer",
                    "description": "DEMO organizer profile for local testing.",
                    "website_url": None,
                    "is_verified": True,
                },
            )
            created["organizers"] += int(was_created)

        organizer_id = organizer_user.id if organizer_user else None
        if organizer_id is None:
            print("No organizer/admin user found; skipping demo events/ticket types.")
            db.commit()
            print("Seed summary:", created)
            return

        now = datetime.now(UTC)
        demo_events = [
            {
                "title": "Demo: Bengaluru Music Night",
                "slug": "demo-bengaluru-music-night",
                "category": "music",
                "venue": "Eventify Demo Hall",
                "start": now + timedelta(days=7),
                "end": now + timedelta(days=7, hours=3),
                "price": Decimal("499.00"),
                "capacity": 300,
                "description": "DEMO EVENT - sample listing for local testing only.",
            },
            {
                "title": "Demo: Tech Builders Meetup",
                "slug": "demo-tech-builders-meetup",
                "category": "technology",
                "venue": "Tech Park Auditorium",
                "start": now + timedelta(days=14),
                "end": now + timedelta(days=14, hours=4),
                "price": Decimal("0.00"),
                "capacity": 500,
                "description": "DEMO EVENT - sample listing for local testing only.",
            },
        ]

        for ev in demo_events:
            event, was_created = get_or_create(
                db,
                Event,
                [Event.slug == ev["slug"]],
                {
                    "organizer_id": organizer_id,
                    "category_id": cat_map[ev["category"]].id,
                    "venue_id": venue_map[ev["venue"]].id,
                    "title": ev["title"],
                    "slug": ev["slug"],
                    "description": ev["description"],
                    "short_description": "DEMO listing (local testing only)",
                    "event_type": "physical",
                    "status": "published",
                    "start_time": ev["start"],
                    "end_time": ev["end"],
                    "registration_open_time": now - timedelta(days=1),
                    "registration_close_time": ev["start"] - timedelta(hours=1),
                    "capacity": ev["capacity"],
                    "available_seats": ev["capacity"],
                    "is_free": ev["price"] == 0,
                    "base_price": ev["price"],
                    "currency": "INR",
                    "is_featured": False,
                    "is_active": True,
                },
            )
            created["events"] += int(was_created)

            tt_name = "General Admission"
            existing_tt = db.scalar(
                select(TicketType).where(
                    TicketType.event_id == event.id, TicketType.name == tt_name
                )
            )
            if not existing_tt:
                db.add(
                    TicketType(
                        event_id=event.id,
                        name=tt_name,
                        description="DEMO ticket type",
                        price=ev["price"],
                        currency="INR",
                        quantity_total=ev["capacity"],
                        quantity_sold=0,
                        is_active=True,
                    )
                )
                db.flush()
                created["ticket_types"] += 1

        db.commit()
        print("Seed summary:", created)
        print("Demo data seeded (idempotent). No users/passwords modified.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
