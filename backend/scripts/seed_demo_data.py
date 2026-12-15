"""Idempotent demo-data seed for the Eventify development database.

Seeds: 10 categories, venues across 8 Indian cities, 2 dedicated demo
organizer accounts (with organizer profiles), 26 published demo events
(fixed timezone-aware 2027 dates), and their ticket types.

Every seeded event is explicitly labeled demo content ("[Demo event]"
description prefix and ``demo-`` slug prefix). No registrations, tickets,
bookings or payments are created.

Safety:
  * Dry-run by default; writes only with ``--execute``.
  * Natural-key lookups (category slug, venue name, user email, event slug,
    ticket-type event+name, organizer user_id) — re-runs create nothing.
  * Single transaction: commit at the end, rollback on any failure.
  * Existing user accounts are never modified; demo organizers are
    separate accounts whose password comes from ``SEED_ORGANIZER_PASSWORD``
    (demo default only suitable for development databases).

Usage (from ``backend/``):
    python scripts/seed_demo_data.py             # dry-run
    python scripts/seed_demo_data.py --execute   # write missing rows

Requires explicit operator approval before ``--execute`` against Neon.
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import UTC, datetime
from decimal import Decimal
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.category import Category
from app.models.event import Event
from app.models.organizer import Organizer
from app.models.registration import TicketType
from app.models.user import User, UserRole
from app.models.venue import Venue

DEMO_PASSWORD = os.environ.get("SEED_ORGANIZER_PASSWORD", "DemoOrganizer123!")

# (name, slug, description)
CATEGORIES = [
    ("Music", "music", "Concerts, gigs and live performances."),
    ("Technology", "technology", "Conferences, meetups and hackathons."),
    ("Business", "business", "Summits, networking and seminars."),
    ("Sports", "sports", "Matches, tournaments and fitness events."),
    ("Food & Drink", "food-drink", "Food festivals and tastings."),
    ("Art & Culture", "art-culture", "Exhibitions, theatre and cultural events."),
    ("Education", "education", "Classes, bootcamps and learning events."),
    ("Health & Wellness", "health-wellness", "Yoga, wellness and fitness sessions."),
    ("Festivals", "festivals", "Cultural and seasonal festivals."),
    ("Workshops", "workshops", "Hands-on workshops and masterclasses."),
]

# Stable, non-hashed public paths (files live in frontend/public/images/).
IMAGES = {
    "music": "/images/event-music.jpg",
    "technology": "/images/event-tech.jpg",
    "business": "/images/event-business.jpg",
    "sports": "/images/event-sports.jpg",
    "food-drink": "/images/event-food.jpg",
    "art-culture": "/images/event-workshop.jpg",
    "education": "/images/event-workshop.jpg",
    "health-wellness": "/images/event-sports.jpg",
    "festivals": "/images/hero-concert.jpg",
    "workshops": "/images/event-workshop.jpg",
}

VENUES = [
    # name, address, city, state, postal_code, capacity
    ("Demo Arena Bengaluru", "100 MG Road", "Bengaluru", "Karnataka", "560001", 1500),
    (
        "Demo Convention Hall Mumbai",
        "200 BKC Road",
        "Mumbai",
        "Maharashtra",
        "400051",
        2500,
    ),
    (
        "Demo Lakeside Pavilion Pune",
        "300 Koregaon Park",
        "Pune",
        "Maharashtra",
        "411001",
        800,
    ),
    (
        "Demo Central Grounds Delhi",
        "400 Connaught Place",
        "Delhi",
        "Delhi",
        "110001",
        3000,
    ),
    (
        "Demo Innovation Hub Hyderabad",
        "500 HITEC City",
        "Hyderabad",
        "Telangana",
        "500081",
        1000,
    ),
    (
        "Demo Marina Hall Chennai",
        "600 Anna Salai",
        "Chennai",
        "Tamil Nadu",
        "600002",
        1200,
    ),
    (
        "Demo Heritage Court Mysuru",
        "700 Palace Road",
        "Mysuru",
        "Karnataka",
        "570001",
        600,
    ),
    (
        "Demo Riverfront Arena Belagavi",
        "800 Tilakwadi",
        "Belagavi",
        "Karnataka",
        "590006",
        900,
    ),
]

ORGANIZERS = [
    # email, full_name, organization_name
    ("demo.organizer@example.com", "Demo Organizer", "Demo Events Co"),
    ("demo.organizer2@example.com", "Demo Organizer Two", "Demo Community Events"),
]

_IST = UTC  # stored as timestamptz; wall-clock hours below are UTC


def _dt(year: int, month: int, day: int, hour: int) -> datetime:
    return datetime(year, month, day, hour, 0, tzinfo=_IST)


# slug, title, category_slug, venue_name, organizer_index,
# start, end, capacity, base_price, is_free, is_featured, ticket_types(name, price, qty)
EVENTS = [
    (
        "demo-neon-nights-music-festival",
        "Neon Nights Music Festival",
        "music",
        "Demo Central Grounds Delhi",
        0,
        _dt(2027, 2, 20, 16),
        _dt(2027, 2, 20, 23),
        3000,
        Decimal("1499.00"),
        False,
        True,
        [
            ("Early Bird", Decimal("999.00"), 1000),
            ("General Admission", Decimal("1499.00"), 1500),
            ("VIP", Decimal("3999.00"), 500),
        ],
    ),
    (
        "demo-futuretech-summit",
        "FutureTech Summit",
        "technology",
        "Demo Convention Hall Mumbai",
        0,
        _dt(2027, 3, 12, 9),
        _dt(2027, 3, 13, 17),
        2500,
        Decimal("2499.00"),
        False,
        True,
        [
            ("Early Bird", Decimal("1999.00"), 800),
            ("General Admission", Decimal("2499.00"), 1400),
            ("VIP", Decimal("5999.00"), 300),
        ],
    ),
    (
        "demo-street-food-carnival",
        "Street Food Carnival",
        "food-drink",
        "Demo Lakeside Pavilion Pune",
        1,
        _dt(2027, 1, 24, 11),
        _dt(2027, 1, 25, 22),
        800,
        Decimal("299.00"),
        False,
        False,
        [("General Admission", Decimal("299.00"), 800)],
    ),
    (
        "demo-founders-and-coffee-meetup",
        "Founders & Coffee Meetup",
        "business",
        "Demo Arena Bengaluru",
        1,
        _dt(2027, 1, 31, 8),
        _dt(2027, 1, 31, 11),
        200,
        Decimal("0.00"),
        True,
        False,
        [("Free Entry", Decimal("0.00"), 200)],
    ),
    (
        "demo-design-sprint-workshop",
        "Design Sprint Workshop",
        "workshops",
        "Demo Innovation Hub Hyderabad",
        0,
        _dt(2027, 2, 6, 10),
        _dt(2027, 2, 6, 17),
        120,
        Decimal("1999.00"),
        False,
        False,
        [("General Admission", Decimal("1999.00"), 120)],
    ),
    (
        "demo-city-marathon-10k",
        "City Marathon 10K",
        "sports",
        "Demo Marina Hall Chennai",
        1,
        _dt(2027, 3, 7, 5),
        _dt(2027, 3, 7, 10),
        1200,
        Decimal("799.00"),
        False,
        True,
        [("General Admission", Decimal("799.00"), 1200)],
    ),
    (
        "demo-ai-and-machine-learning-conference",
        "AI and Machine Learning Conference",
        "technology",
        "Demo Arena Bengaluru",
        0,
        _dt(2027, 4, 16, 9),
        _dt(2027, 4, 17, 18),
        1500,
        Decimal("2999.00"),
        False,
        True,
        [
            ("Early Bird", Decimal("2499.00"), 500),
            ("General Admission", Decimal("2999.00"), 800),
            ("VIP", Decimal("6999.00"), 200),
        ],
    ),
    (
        "demo-startup-networking-expo",
        "Startup Networking Expo",
        "business",
        "Demo Innovation Hub Hyderabad",
        0,
        _dt(2027, 2, 27, 10),
        _dt(2027, 2, 27, 18),
        1000,
        Decimal("499.00"),
        False,
        False,
        [
            ("Early Bird", Decimal("349.00"), 400),
            ("General Admission", Decimal("499.00"), 600),
        ],
    ),
    (
        "demo-photography-masterclass",
        "Photography Masterclass",
        "art-culture",
        "Demo Heritage Court Mysuru",
        1,
        _dt(2027, 3, 20, 10),
        _dt(2027, 3, 21, 16),
        80,
        Decimal("3499.00"),
        False,
        False,
        [("General Admission", Decimal("3499.00"), 80)],
    ),
    (
        "demo-kannada-cultural-festival",
        "Kannada Cultural Festival",
        "festivals",
        "Demo Riverfront Arena Belagavi",
        1,
        _dt(2027, 4, 3, 12),
        _dt(2027, 4, 4, 21),
        900,
        Decimal("0.00"),
        True,
        True,
        [("Free Entry", Decimal("0.00"), 900)],
    ),
    (
        "demo-web-development-bootcamp",
        "Web Development Bootcamp",
        "education",
        "Demo Arena Bengaluru",
        0,
        _dt(2027, 5, 10, 9),
        _dt(2027, 5, 14, 17),
        300,
        Decimal("4999.00"),
        False,
        False,
        [
            ("Early Bird", Decimal("3999.00"), 100),
            ("General Admission", Decimal("4999.00"), 200),
        ],
    ),
    (
        "demo-college-innovation-hackathon",
        "College Innovation Hackathon",
        "technology",
        "Demo Lakeside Pavilion Pune",
        1,
        _dt(2027, 2, 13, 8),
        _dt(2027, 2, 14, 20),
        800,
        Decimal("0.00"),
        True,
        False,
        [("Free Entry", Decimal("0.00"), 800)],
    ),
    (
        "demo-indie-rock-night",
        "Indie Rock Night",
        "music",
        "Demo Arena Bengaluru",
        1,
        _dt(2027, 3, 27, 18),
        _dt(2027, 3, 27, 23),
        1500,
        Decimal("899.00"),
        False,
        False,
        [("General Admission", Decimal("899.00"), 1500)],
    ),
    (
        "demo-yoga-and-wellness-retreat",
        "Yoga and Wellness Retreat",
        "health-wellness",
        "Demo Heritage Court Mysuru",
        1,
        _dt(2027, 4, 24, 6),
        _dt(2027, 4, 25, 12),
        150,
        Decimal("1499.00"),
        False,
        False,
        [("General Admission", Decimal("1499.00"), 150)],
    ),
    (
        "demo-digital-marketing-workshop",
        "Digital Marketing Workshop",
        "workshops",
        "Demo Convention Hall Mumbai",
        0,
        _dt(2027, 5, 22, 10),
        _dt(2027, 5, 22, 17),
        250,
        Decimal("1799.00"),
        False,
        False,
        [("General Admission", Decimal("1799.00"), 250)],
    ),
    (
        "demo-state-football-league-final",
        "State Football League Final",
        "sports",
        "Demo Riverfront Arena Belagavi",
        0,
        _dt(2027, 5, 29, 16),
        _dt(2027, 5, 29, 20),
        900,
        Decimal("499.00"),
        False,
        False,
        [("General Admission", Decimal("499.00"), 900)],
    ),
    (
        "demo-fine-dining-pop-up",
        "Fine Dining Pop-Up",
        "food-drink",
        "Demo Marina Hall Chennai",
        1,
        _dt(2027, 6, 5, 19),
        _dt(2027, 6, 5, 23),
        120,
        Decimal("3999.00"),
        False,
        False,
        [
            ("General Admission", Decimal("3999.00"), 100),
            ("VIP", Decimal("6999.00"), 20),
        ],
    ),
    (
        "demo-modern-art-exhibition",
        "Modern Art Exhibition Opening",
        "art-culture",
        "Demo Convention Hall Mumbai",
        0,
        _dt(2027, 1, 16, 11),
        _dt(2027, 1, 23, 20),
        2500,
        Decimal("199.00"),
        False,
        False,
        [("General Admission", Decimal("199.00"), 2500)],
    ),
    (
        "demo-interview-skills-bootcamp",
        "Interview Skills Bootcamp",
        "education",
        "Demo Lakeside Pavilion Pune",
        1,
        _dt(2027, 6, 12, 10),
        _dt(2027, 6, 12, 16),
        200,
        Decimal("999.00"),
        False,
        False,
        [("General Admission", Decimal("999.00"), 200)],
    ),
    (
        "demo-winter-light-festival",
        "Winter Light Festival",
        "festivals",
        "Demo Central Grounds Delhi",
        0,
        _dt(2027, 1, 9, 17),
        _dt(2027, 1, 11, 22),
        3000,
        Decimal("599.00"),
        False,
        True,
        [
            ("General Admission", Decimal("599.00"), 2500),
            ("VIP", Decimal("1499.00"), 500),
        ],
    ),
    (
        "demo-mindfulness-morning-session",
        "Mindfulness Morning Session",
        "health-wellness",
        "Demo Arena Bengaluru",
        1,
        _dt(2027, 6, 19, 7),
        _dt(2027, 6, 19, 9),
        100,
        Decimal("0.00"),
        True,
        False,
        [("Free Entry", Decimal("0.00"), 100)],
    ),
    (
        "demo-product-management-meetup",
        "Product Management Meetup",
        "business",
        "Demo Innovation Hub Hyderabad",
        0,
        _dt(2027, 6, 26, 18),
        _dt(2027, 6, 26, 21),
        1000,
        Decimal("0.00"),
        True,
        False,
        [("Free Entry", Decimal("0.00"), 1000)],
    ),
    (
        "demo-blockchain-and-web3-meetup",
        "Blockchain and Web3 Meetup",
        "technology",
        "Demo Lakeside Pavilion Pune",
        0,
        _dt(2027, 7, 10, 18),
        _dt(2027, 7, 10, 21),
        800,
        Decimal("599.00"),
        False,
        False,
        [("General Admission", Decimal("599.00"), 800)],
    ),
    (
        "demo-classical-music-evening",
        "Classical Music Evening",
        "music",
        "Demo Marina Hall Chennai",
        1,
        _dt(2027, 7, 17, 18),
        _dt(2027, 7, 17, 21),
        1200,
        Decimal("1299.00"),
        False,
        False,
        [("General Admission", Decimal("1299.00"), 1200)],
    ),
    (
        "demo-robotics-workshop-for-students",
        "Robotics Workshop for Students",
        "workshops",
        "Demo Arena Bengaluru",
        0,
        _dt(2027, 8, 7, 10),
        _dt(2027, 8, 7, 16),
        150,
        Decimal("999.00"),
        False,
        False,
        [("General Admission", Decimal("999.00"), 150)],
    ),
    (
        "demo-farm-to-table-dinner",
        "Farm to Table Dinner",
        "food-drink",
        "Demo Heritage Court Mysuru",
        1,
        _dt(2027, 8, 21, 19),
        _dt(2027, 8, 21, 23),
        120,
        Decimal("2499.00"),
        False,
        False,
        [("General Admission", Decimal("2499.00"), 120)],
    ),
]


class Counter:
    def __init__(self) -> None:
        self.created = 0
        self.skipped = 0

    def create(self, label: str, execute: bool) -> None:
        self.created += 1
        print(f"  {'CREATE' if execute else 'WOULD CREATE'}  {label}")

    def skip(self, label: str) -> None:
        self.skipped += 1
        print(f"  SKIP (exists)    {label}")


def seed(db: Session, execute: bool) -> Counter:
    counter = Counter()

    categories: dict[str, Category] = {}
    for name, slug, description in CATEGORIES:
        existing = db.scalar(select(Category).where(Category.slug == slug))
        if existing is not None:
            counter.skip(f"category slug={slug}")
            categories[slug] = existing
            continue
        category = Category(
            name=name, slug=slug, description=description, is_active=True
        )
        counter.create(f"category slug={slug}", execute)
        if execute:
            db.add(category)
            db.flush()
        categories[slug] = category

    venues: dict[str, Venue] = {}
    for name, address, city, state, postal_code, capacity in VENUES:
        existing = db.scalar(select(Venue).where(Venue.name == name))
        if existing is not None:
            counter.skip(f"venue name={name}")
            venues[name] = existing
            continue
        venue = Venue(
            name=name,
            address=address,
            city=city,
            state=state,
            country="India",
            postal_code=postal_code,
            capacity=capacity,
            description=f"[Demo venue] {city} demo venue.",
            is_active=True,
        )
        counter.create(f"venue name={name} city={city}", execute)
        if execute:
            db.add(venue)
            db.flush()
        venues[name] = venue

    organizers: list[User] = []
    for email, full_name, org_name in ORGANIZERS:
        user = db.scalar(select(User).where(User.email == email))
        if user is not None:
            counter.skip(f"organizer user email={email}")
        else:
            user = User(
                full_name=full_name,
                email=email,
                password_hash=hash_password(DEMO_PASSWORD),
                role=UserRole.ORGANIZER.value,
                is_active=True,
            )
            counter.create(f"organizer user email={email}", execute)
            if execute:
                db.add(user)
                db.flush()
        organizers.append(user)

        profile = None
        if user.id is not None:
            profile = db.scalar(select(Organizer).where(Organizer.user_id == user.id))
        if profile is not None:
            counter.skip(f"organizer profile user={email}")
        else:
            counter.create(f"organizer profile org={org_name}", execute)
            if execute:
                db.add(
                    Organizer(
                        user_id=user.id,
                        organization_name=org_name,
                        description="[Demo organizer profile]",
                        is_verified=False,
                    )
                )

    for (
        slug,
        title,
        category_slug,
        venue_name,
        organizer_index,
        start_time,
        end_time,
        capacity,
        base_price,
        is_free,
        is_featured,
        ticket_specs,
    ) in EVENTS:
        event = db.scalar(select(Event).where(Event.slug == slug))
        if event is not None:
            counter.skip(f"event slug={slug}")
        else:
            event = Event(
                organizer_id=organizers[organizer_index].id,
                category_id=categories[category_slug].id,
                venue_id=venues[venue_name].id,
                title=title,
                slug=slug,
                description=(
                    f"[Demo event] {title} — demonstration content seeded "
                    "for development. Not a real-world event."
                ),
                short_description=f"[Demo] {title}",
                event_type="physical",
                banner_url=IMAGES[category_slug],
                status="published",
                start_time=start_time,
                end_time=end_time,
                capacity=capacity,
                available_seats=capacity,
                is_free=is_free,
                base_price=base_price,
                currency="INR",
                is_featured=is_featured,
                is_active=True,
            )
            counter.create(f"event slug={slug} city={venues[venue_name].city}", execute)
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
                counter.skip(f"ticket_type event={slug} name={tt_name}")
                continue
            counter.create(f"ticket_type event={slug} name={tt_name}", execute)
            if execute:
                db.add(
                    TicketType(
                        event_id=event.id,
                        name=tt_name,
                        description=f"[Demo] {tt_name} for {title}.",
                        price=tt_price,
                        quantity=tt_quantity,
                    )
                )

    if execute:
        db.commit()
    else:
        db.rollback()
    return counter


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
    is_local_db = parsed.hostname in ("127.0.0.1", "localhost", "::1")
    if args.execute and not is_local_db and os.environ.get("SEED_ALLOW_REMOTE") != "1":
        print(
            "Refusing to seed a remote database without SEED_ALLOW_REMOTE=1. "
            "Demo organizer accounts use a shared development password and "
            "must never be created in production unintentionally.",
            file=sys.stderr,
        )
        return 2
    print(
        f"Target database: host={parsed.hostname} "
        f"db={parsed.path.lstrip('/')} port={parsed.port}"
    )
    print(f"Mode: {'EXECUTE' if args.execute else 'DRY-RUN (no writes)'}")
    if not args.execute:
        print("Re-run with --execute (after approval) to apply.")

    try:
        with SessionLocal() as db:
            counter = seed(db, execute=args.execute)
    except Exception as exc:  # transaction already rolled back by session close
        print(
            f"Seed failed, transaction rolled back: {type(exc).__name__}",
            file=sys.stderr,
        )
        return 1

    print(f"Done. created={counter.created} skipped={counter.skipped}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
