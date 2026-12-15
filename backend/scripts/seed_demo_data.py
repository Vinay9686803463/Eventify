"""Idempotent DEMO seed for Eventify (local/dev only).

Creates demo categories, venues, a demo organizer profile (for an existing
organizer/admin user if present), demo published events, and ticket types.

SAFETY:
- Idempotent: safe to re-run (get-or-create by natural keys/slugs).
- Does NOT delete/truncate/drop data.
- Does NOT create or modify user credentials/passwords.
- Demo content only; clearly labeled [DEMO].

Run (only with explicit approval):
    cd backend
    .venv/bin/python -m scripts.seed_demo_data
"""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.booking import Booking, BookingItem  # noqa: F401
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

DEMO_CATEGORIES = [
    ("Music", "music", "Concerts, gigs and live music experiences."),
    ("Technology", "technology", "Tech meetups, conferences and product launches."),
    ("Business", "business", "Networking, startups and leadership events."),
    ("Sports", "sports", "Matches, tournaments and fitness events."),
    ("Food & Drink", "food-drink", "Food festivals, tastings and culinary events."),
    ("Art & Culture", "art-culture", "Exhibitions, theatre and cultural experiences."),
    ("Education", "education", "Learning sessions, talks and academic events."),
    ("Health & Wellness", "health-wellness", "Wellness, yoga and mindfulness events."),
    ("Festivals", "festivals", "Community celebrations and festivals."),
    ("Workshops", "workshops", "Hands-on practical workshops."),
]

DEMO_VENUES = [
    (
        "Bengaluru Palace Grounds",
        "Jayamahal Road",
        "Bengaluru",
        "Karnataka",
        "India",
        "560006",
        5000,
    ),
    (
        "NIMHANS Convention Centre",
        "Hosur Road",
        "Bengaluru",
        "Karnataka",
        "India",
        "560029",
        1200,
    ),
    (
        "Jio World Convention Centre",
        "BKC",
        "Mumbai",
        "Maharashtra",
        "India",
        "400098",
        3000,
    ),
    ("Prithvi Theatre", "Juhu", "Mumbai", "Maharashtra", "India", "400049", 300),
    (
        "Pune International Centre",
        "Senapati Bapat Road",
        "Pune",
        "Maharashtra",
        "India",
        "411016",
        800,
    ),
    ("Mahalaxmi Lawns", "Karve Nagar", "Pune", "Maharashtra", "India", "411052", 2000),
    ("Pragati Maidan", "Mathura Road", "Delhi", "Delhi", "India", "110001", 4000),
    ("India Habitat Centre", "Lodhi Road", "Delhi", "Delhi", "India", "110003", 600),
    (
        "HITEX Exhibition Center",
        "Izzat Nagar",
        "Hyderabad",
        "Telangana",
        "India",
        "500084",
        3500,
    ),
    ("T-Hub", "Raidurg", "Hyderabad", "Telangana", "India", "500081", 500),
    (
        "Chennai Trade Centre",
        "Nandambakkam",
        "Chennai",
        "Tamil Nadu",
        "India",
        "600089",
        2500,
    ),
    ("Music Academy", "TTK Road", "Chennai", "Tamil Nadu", "India", "600014", 700),
]


def get_or_create(db, model, where, defaults):
    obj = db.scalar(select(model).where(*where))
    if obj:
        return obj, False
    obj = model(**defaults)
    db.add(obj)
    db.flush()
    return obj, True


def fixed_dt(year, month, day, hour=10, minute=0):
    return datetime(year, month, day, hour, minute, tzinfo=UTC)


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
        cat_map = {}
        for name, slug, desc in DEMO_CATEGORIES:
            obj, was = get_or_create(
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
            created["categories"] += int(was)

        venue_map = {}
        for name, addr, city, state, country, postal, cap in DEMO_VENUES:
            obj, was = get_or_create(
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
            created["venues"] += int(was)

        organizer_user = db.scalar(
            select(User).where(User.role.in_(["organizer", "admin"])).order_by(User.id)
        )
        if not organizer_user:
            print("No organizer/admin user found; cannot create demo events.")
            print("Create an organizer user first (this script changes no passwords).")
            db.commit()
            print("Seed summary:", created)
            return

        organizer_profile, was = get_or_create(
            db,
            Organizer,
            [Organizer.user_id == organizer_user.id],
            {
                "user_id": organizer_user.id,
                "organization_name": "Eventify Demo Organizer",
                "description": "DEMO organizer profile for local testing only.",
                "website_url": None,
                "is_verified": True,
            },
        )
        created["organizers"] += int(was)

        # 20 demo events across 6 cities. Fixed dates for deterministic seeding.
        events = [
            (
                "[DEMO] Bengaluru Indie Music Night",
                "demo-bengaluru-indie-music-night",
                "music",
                "Bengaluru Palace Grounds",
                "Bengaluru",
                fixed_dt(2026, 4, 10, 18, 0),
                fixed_dt(2026, 4, 10, 22, 0),
                Decimal("799.00"),
                500,
                True,
            ),
            (
                "[DEMO] Chennai Classical Evening",
                "demo-chennai-classical-evening",
                "music",
                "Music Academy",
                "Chennai",
                fixed_dt(2026, 4, 12, 17, 30),
                fixed_dt(2026, 4, 12, 20, 30),
                Decimal("499.00"),
                600,
                False,
            ),
            (
                "[DEMO] India DevConf 2026",
                "demo-india-devconf-2026",
                "technology",
                "T-Hub",
                "Hyderabad",
                fixed_dt(2026, 4, 15, 9, 0),
                fixed_dt(2026, 4, 15, 17, 0),
                Decimal("2499.00"),
                400,
                True,
            ),
            (
                "[DEMO] AI Builders Meetup",
                "demo-ai-builders-meetup",
                "technology",
                "NIMHANS Convention Centre",
                "Bengaluru",
                fixed_dt(2026, 4, 18, 10, 0),
                fixed_dt(2026, 4, 18, 13, 0),
                Decimal("0.00"),
                300,
                False,
            ),
            (
                "[DEMO] Startup Pitch Breakfast",
                "demo-startup-pitch-breakfast",
                "business",
                "Jio World Convention Centre",
                "Mumbai",
                fixed_dt(2026, 4, 20, 8, 30),
                fixed_dt(2026, 4, 20, 11, 30),
                Decimal("999.00"),
                200,
                False,
            ),
            (
                "[DEMO] Women in Leadership Summit",
                "demo-women-in-leadership-summit",
                "business",
                "India Habitat Centre",
                "Delhi",
                fixed_dt(2026, 4, 22, 9, 30),
                fixed_dt(2026, 4, 22, 16, 0),
                Decimal("1499.00"),
                250,
                True,
            ),
            (
                "[DEMO] Pune City 10K Run",
                "demo-pune-city-10k-run",
                "sports",
                "Mahalaxmi Lawns",
                "Pune",
                fixed_dt(2026, 4, 25, 5, 30),
                fixed_dt(2026, 4, 25, 9, 30),
                Decimal("699.00"),
                1500,
                False,
            ),
            (
                "[DEMO] Hyderabad Football Fan Fest",
                "demo-hyderabad-football-fan-fest",
                "sports",
                "HITEX Exhibition Center",
                "Hyderabad",
                fixed_dt(2026, 4, 27, 16, 0),
                fixed_dt(2026, 4, 27, 21, 0),
                Decimal("399.00"),
                2000,
                False,
            ),
            (
                "[DEMO] Mumbai Street Food Carnival",
                "demo-mumbai-street-food-carnival",
                "food-drink",
                "Jio World Convention Centre",
                "Mumbai",
                fixed_dt(2026, 5, 2, 12, 0),
                fixed_dt(2026, 5, 2, 22, 0),
                Decimal("299.00"),
                2500,
                True,
            ),
            (
                "[DEMO] Delhi Chaat & Chai Festival",
                "demo-delhi-chaat-chai-festival",
                "food-drink",
                "Pragati Maidan",
                "Delhi",
                fixed_dt(2026, 5, 4, 11, 0),
                fixed_dt(2026, 5, 4, 20, 0),
                Decimal("0.00"),
                3000,
                False,
            ),
            (
                "[DEMO] Bengaluru Art Walk",
                "demo-bengaluru-art-walk",
                "art-culture",
                "Bengaluru Palace Grounds",
                "Bengaluru",
                fixed_dt(2026, 5, 6, 10, 0),
                fixed_dt(2026, 5, 6, 18, 0),
                Decimal("199.00"),
                800,
                False,
            ),
            (
                "[DEMO] Pune Theatre Night",
                "demo-pune-theatre-night",
                "art-culture",
                "Pune International Centre",
                "Pune",
                fixed_dt(2026, 5, 8, 18, 30),
                fixed_dt(2026, 5, 8, 21, 30),
                Decimal("599.00"),
                500,
                False,
            ),
            (
                "[DEMO] Data Science Bootcamp",
                "demo-data-science-bootcamp",
                "education",
                "T-Hub",
                "Hyderabad",
                fixed_dt(2026, 5, 10, 9, 0),
                fixed_dt(2026, 5, 10, 16, 0),
                Decimal("1999.00"),
                150,
                False,
            ),
            (
                "[DEMO] Career Growth Masterclass",
                "demo-career-growth-masterclass",
                "education",
                "Chennai Trade Centre",
                "Chennai",
                fixed_dt(2026, 5, 12, 14, 0),
                fixed_dt(2026, 5, 12, 17, 0),
                Decimal("0.00"),
                400,
                False,
            ),
            (
                "[DEMO] Mindful Yoga Morning",
                "demo-mindful-yoga-morning",
                "health-wellness",
                "India Habitat Centre",
                "Delhi",
                fixed_dt(2026, 5, 14, 6, 30),
                fixed_dt(2026, 5, 14, 8, 30),
                Decimal("299.00"),
                120,
                False,
            ),
            (
                "[DEMO] Wellness & Nutrition Expo",
                "demo-wellness-nutrition-expo",
                "health-wellness",
                "Pragati Maidan",
                "Delhi",
                fixed_dt(2026, 5, 16, 10, 0),
                fixed_dt(2026, 5, 16, 18, 0),
                Decimal("499.00"),
                1000,
                False,
            ),
            (
                "[DEMO] Holi Colors Festival",
                "demo-holi-colors-festival",
                "festivals",
                "Mahalaxmi Lawns",
                "Pune",
                fixed_dt(2026, 5, 18, 9, 0),
                fixed_dt(2026, 5, 18, 17, 0),
                Decimal("899.00"),
                2000,
                True,
            ),
            (
                "[DEMO] Summer Culture Fest",
                "demo-summer-culture-fest",
                "festivals",
                "Chennai Trade Centre",
                "Chennai",
                fixed_dt(2026, 5, 20, 15, 0),
                fixed_dt(2026, 5, 20, 22, 0),
                Decimal("399.00"),
                1800,
                False,
            ),
            (
                "[DEMO] UX Design Sprint Workshop",
                "demo-ux-design-sprint-workshop",
                "workshops",
                "NIMHANS Convention Centre",
                "Bengaluru",
                fixed_dt(2026, 5, 22, 10, 0),
                fixed_dt(2026, 5, 22, 16, 0),
                Decimal("1299.00"),
                80,
                False,
            ),
            (
                "[DEMO] Photography Basics Workshop",
                "demo-photography-basics-workshop",
                "workshops",
                "Prithvi Theatre",
                "Mumbai",
                fixed_dt(2026, 5, 24, 11, 0),
                fixed_dt(2026, 5, 24, 14, 0),
                Decimal("0.00"),
                60,
                False,
            ),
        ]

        for (
            title,
            slug,
            cat_slug,
            venue_name,
            _city,
            start,
            end,
            price,
            capacity,
            featured,
        ) in events:
            category = cat_map[cat_slug]
            venue = venue_map[venue_name]
            event, was = get_or_create(
                db,
                Event,
                [Event.slug == slug],
                {
                    "organizer_id": organizer_user.id,
                    "category_id": category.id,
                    "venue_id": venue.id,
                    "title": title,
                    "slug": slug,
                    "description": (
                        f"{title} is a DEMO event listing for Eventify testing. "
                        "Not a real event."
                    ),
                    "short_description": "DEMO listing for local testing only.",
                    "event_type": "physical",
                    "status": "published",
                    "start_time": start,
                    "end_time": end,
                    "registration_open_time": fixed_dt(2026, 3, 1, 0, 0),
                    "registration_close_time": start,
                    "capacity": capacity,
                    "available_seats": capacity,
                    "is_free": price == Decimal("0.00"),
                    "base_price": price,
                    "currency": "INR",
                    "is_featured": featured,
                    "is_active": True,
                },
            )
            created["events"] += int(was)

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
                        description="DEMO ticket type (not a real ticket).",
                        price=price,
                        currency="INR",
                        quantity_total=capacity,
                        quantity_sold=0,
                        is_active=True,
                    )
                )
                db.flush()
                created["ticket_types"] += 1

        db.commit()
        print("DEMO seed summary:", created)
        print("No users/passwords were created or modified.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
