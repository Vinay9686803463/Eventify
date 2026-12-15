"""Idempotent demo-data seed for Eventify development databases.

Creates (only if missing): demo categories, venues, one demo organizer
user, published demo events, and their ticket types.

Safety:
  * Dry-run by default. Nothing is written unless ``--execute`` is passed.
  * Natural-key lookups (category slug, venue name, user email, event slug,
    ticket-type name) make re-runs no-ops for existing rows.
  * Existing users/events are never overwritten or deleted.
  * The target database host/name is printed (never credentials) so the
    operator can confirm which database will be written to.

Usage:
    python seed_demo.py            # dry-run, prints planned inserts
    python seed_demo.py --execute  # writes missing rows only

Requires explicit operator approval before running with --execute
against the production Neon database.
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.category import Category
from app.models.event import Event
from app.models.registration import TicketType
from app.models.user import User, UserRole
from app.models.venue import Venue

DEMO_ORGANIZER_EMAIL = "demo.organizer@example.com"
# Demo-only password; override with SEED_ORGANIZER_PASSWORD in real use.
DEMO_ORGANIZER_PASSWORD = os.environ.get(
    "SEED_ORGANIZER_PASSWORD",
    "DemoOrganizer123!",
)

CATEGORIES = [
    ("Music", "music", "Concerts, gigs and live performances."),
    ("Technology", "technology", "Conferences, meetups and hackathons."),
    ("Business", "business", "Summits, networking and seminars."),
    ("Sports", "sports", "Matches, tournaments and fitness events."),
    ("Food & Drink", "food-drink", "Food festivals and tastings."),
]

VENUES = [
    {
        "name": "Demo Arena",
        "address": "1 Demo Street",
        "city": "Bengaluru",
        "state": "Karnataka",
        "country": "India",
        "postal_code": "560001",
        "capacity": 500,
    },
    {
        "name": "Demo Convention Hall",
        "address": "2 Demo Avenue",
        "city": "Mumbai",
        "state": "Maharashtra",
        "country": "India",
        "postal_code": "400001",
        "capacity": 1200,
    },
]


def _future(days: int, hour: int = 10) -> datetime:
    base = datetime.now(UTC).replace(hour=hour, minute=0, second=0, microsecond=0)
    return base + timedelta(days=days)


def _event_specs(now: datetime) -> list[dict]:
    return [
        {
            "slug": "demo-tech-summit",
            "title": "Demo Tech Summit",
            "category_slug": "technology",
            "venue_name": "Demo Convention Hall",
            "description": "Demo technology conference (seed data).",
            "start_time": now + timedelta(days=30),
            "end_time": now + timedelta(days=30, hours=8),
            "capacity": 1200,
            "base_price": Decimal("1499.00"),
            "is_free": False,
            "is_featured": True,
            "ticket_types": [
                ("General", Decimal("1499.00"), 1000),
                ("VIP", Decimal("3999.00"), 200),
            ],
        },
        {
            "slug": "demo-music-night",
            "title": "Demo Music Night",
            "category_slug": "music",
            "venue_name": "Demo Arena",
            "description": "Demo live music evening (seed data).",
            "start_time": now + timedelta(days=45),
            "end_time": now + timedelta(days=45, hours=4),
            "capacity": 500,
            "base_price": Decimal("799.00"),
            "is_free": False,
            "is_featured": False,
            "ticket_types": [("General", Decimal("799.00"), 500)],
        },
        {
            "slug": "demo-community-meetup",
            "title": "Demo Community Meetup",
            "category_slug": "business",
            "venue_name": "Demo Arena",
            "description": "Free demo community meetup (seed data).",
            "start_time": now + timedelta(days=14),
            "end_time": now + timedelta(days=14, hours=3),
            "capacity": 200,
            "base_price": Decimal("0.00"),
            "is_free": True,
            "is_featured": False,
            "ticket_types": [("General", Decimal("0.00"), 200)],
        },
    ]


def seed(db: Session, execute: bool) -> dict[str, int]:
    counts = {"created": 0, "skipped": 0}

    def note_created(label: str) -> None:
        counts["created"] += 1
        print(f"  {'CREATE' if execute else 'WOULD CREATE'}  {label}")

    def note_skipped(label: str) -> None:
        counts["skipped"] += 1
        print(f"  SKIP (exists)    {label}")

    # --- Categories (by slug) ---
    categories: dict[str, Category] = {}
    for name, slug, description in CATEGORIES:
        existing = db.scalar(select(Category).where(Category.slug == slug))
        if existing is not None:
            note_skipped(f"category slug={slug}")
            categories[slug] = existing
            continue
        category = Category(name=name, slug=slug, description=description)
        note_created(f"category slug={slug}")
        if execute:
            db.add(category)
            db.flush()
        categories[slug] = category

    # --- Venues (by name) ---
    venues: dict[str, Venue] = {}
    for spec in VENUES:
        existing = db.scalar(select(Venue).where(Venue.name == spec["name"]))
        if existing is not None:
            note_skipped(f"venue name={spec['name']}")
            venues[spec["name"]] = existing
            continue
        venue = Venue(**spec)
        note_created(f"venue name={spec['name']}")
        if execute:
            db.add(venue)
            db.flush()
        venues[spec["name"]] = venue

    # --- Demo organizer (by email) ---
    organizer = db.scalar(select(User).where(User.email == DEMO_ORGANIZER_EMAIL))
    if organizer is not None:
        note_skipped(f"organizer email={DEMO_ORGANIZER_EMAIL}")
    else:
        organizer = User(
            full_name="Demo Organizer",
            email=DEMO_ORGANIZER_EMAIL,
            password_hash=hash_password(DEMO_ORGANIZER_PASSWORD),
            role=UserRole.ORGANIZER.value,
            is_active=True,
        )
        note_created(f"organizer email={DEMO_ORGANIZER_EMAIL}")
        if execute:
            db.add(organizer)
            db.flush()

    # --- Events (by slug) + ticket types (by event + name) ---
    now = datetime.now(UTC)
    for spec in _event_specs(now):
        ticket_specs = spec.pop("ticket_types")
        category_slug = spec.pop("category_slug")
        venue_name = spec.pop("venue_name")

        event = db.scalar(select(Event).where(Event.slug == spec["slug"]))
        if event is not None:
            note_skipped(f"event slug={spec['slug']}")
        else:
            event = Event(
                organizer_id=organizer.id,
                category_id=categories[category_slug].id,
                venue_id=venues[venue_name].id,
                event_type="physical",
                status="published",
                available_seats=spec["capacity"],
                currency="INR",
                is_active=True,
                **spec,
            )
            note_created(f"event slug={spec['slug']}")
            if execute:
                db.add(event)
                db.flush()

        for tt_name, tt_price, tt_quantity in ticket_specs:
            existing_tt = None
            if event.id is not None:
                existing_tt = db.scalar(
                    select(TicketType).where(
                        TicketType.event_id == event.id,
                        TicketType.name == tt_name,
                    )
                )
            if existing_tt is not None:
                note_skipped(f"ticket_type event={spec['slug']} name={tt_name}")
                continue
            note_created(f"ticket_type event={spec['slug']} name={tt_name}")
            if execute:
                db.add(
                    TicketType(
                        event_id=event.id,
                        name=tt_name,
                        price=tt_price,
                        quantity=tt_quantity,
                    )
                )

    if execute:
        db.commit()
    else:
        db.rollback()
    return counts


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--execute",
        action="store_true",
        help="Actually write rows. Without this flag the script is a dry-run.",
    )
    args = parser.parse_args(argv)

    raw_url = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
    parsed = urlparse(raw_url)
    db_name = parsed.path.lstrip("/")
    print(f"Target database: host={parsed.hostname} db={db_name} port={parsed.port}")
    print(f"Mode: {'EXECUTE' if args.execute else 'DRY-RUN (no writes)'}")
    if not args.execute:
        print("Re-run with --execute (after approval) to apply.")

    with SessionLocal() as db:
        counts = seed(db, execute=args.execute)

    print(f"Done. created={counts['created']} skipped={counts['skipped']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
