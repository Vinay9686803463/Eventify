"""Seed only the harness's socket-only PostgreSQL template, using real services."""

import json
import os
import secrets
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import text


def main():
    directory = Path(os.environ["E2E_PG_SOCKET"]).resolve(strict=True)
    port = int(os.environ["E2E_PG_PORT"])
    expected = (
        f"postgresql+psycopg://postgres@/eventify_seed?host={directory}&port={port}"
    )
    if (
        os.environ["DATABASE_URL"] != expected
        or not (directory / f".s.PGSQL.{port}").is_socket()
        or os.environ["EMAIL_PROVIDER"] != "none"
    ):
        raise RuntimeError("Expected a private harness database")

    from app.core.security import hash_password
    from app.db.session import SessionLocal
    from app.models.category import Category
    from app.models.event import Event
    from app.models.organizer import Organizer
    from app.models.registration import TicketType
    from app.models.user import User
    from app.models.venue import Venue
    from app.schemas.registration import RegistrationCreate
    from app.services import attendance_service, registration_service
    from app.services.qr_service import qr_png_bytes
    from app.services.user_features_service import add_favorite

    accounts = {
        "admin": ["admin.test@example.com", secrets.token_urlsafe(24)],
        "attendee": ["fixture.attendee@example.com", secrets.token_urlsafe(24)],
        "organizer": ["demo.organizer@example.com", secrets.token_urlsafe(24)],
        "guest": ["second.attendee@example.com", secrets.token_urlsafe(24)],
        "other": ["second.organizer@example.com", secrets.token_urlsafe(24)],
    }
    with SessionLocal() as db:
        if not db.scalar(
            text(
                "SELECT current_database()='eventify_seed' AND inet_server_addr()"
                " IS NULL AND current_setting('listen_addresses')=''"
                " AND current_setting('unix_socket_directories')=:directory"
            ),
            {"directory": str(directory)},
        ):
            raise RuntimeError("Refusing a shared database")
        users = {}
        for role, (email, password) in accounts.items():
            users[role] = User(
                full_name=f"Fixture {role.title()}",
                email=email,
                password_hash=hash_password(password),
                role={"guest": "attendee", "other": "organizer"}.get(role, role),
                email_verified=True,
                is_active=True,
            )
        db.add_all(users.values())
        db.flush()
        org = users["organizer"]
        attendee = users["attendee"]
        db.add(
            Organizer(user_id=org.id, organization_name="Demo Org", is_verified=True)
        )
        for i in range(12):
            db.add(
                User(
                    full_name=f"Sample Customer {i}",
                    email=f"sample{i}@example.com",
                    password_hash=attendee.password_hash,
                    role="attendee",
                )
            )
        music = Category(name="Music", slug="music")
        tech = Category(name="Technology", slug="technology")
        venue = Venue(
            name="Indiranagar Club",
            address="12th Main",
            city="Bengaluru",
            state="KA",
            country="India",
            capacity=500,
        )
        db.add_all([music, tech, venue])
        db.flush()
        now = datetime.now(UTC)

        def event(title, starts, price=0, capacity=50, *, featured=False):
            item = Event(
                title=title,
                slug=title.lower().replace(" & ", " ").replace(" ", "-"),
                description=f"Full description of {title}",
                short_description=title,
                status="published",
                start_time=starts,
                end_time=starts + timedelta(hours=4),
                capacity=capacity,
                available_seats=capacity,
                is_free=not price,
                base_price=Decimal(price),
                is_featured=featured,
                category_id=music.id if featured else tech.id,
                venue_id=venue.id,
                organizer_id=org.id,
            )
            db.add(item)
            db.flush()
            return item

        winter = event(
            "Winter Light Festival", now + timedelta(hours=1), 599, 200, featured=True
        )
        coffee = event("Founders & Coffee Meetup", now + timedelta(days=10))
        full = event("Small Workshop", now + timedelta(days=3), capacity=1)
        for i in range(1, 30):
            event(f"Extra Event {i}", now + timedelta(days=30 + i), 250 if i % 2 else 0)
        paid = TicketType(event_id=winter.id, name="Standard", price=599, quantity=200)
        free = TicketType(event_id=coffee.id, name="Free Entry", price=0, quantity=50)
        db.add_all([paid, free])
        db.commit()
        reg = registration_service.register_for_event(
            db,
            event_id=winter.id,
            user=attendee,
            data=RegistrationCreate(ticket_type_id=paid.id, quantity=2),
        )
        reg = registration_service.pay_demo_registration(
            db, registration_id=reg.id, actor=attendee, outcome="success"
        )
        reserved = registration_service.register_for_event(
            db, event_id=full.id, user=attendee, data=RegistrationCreate()
        )
        add_favorite(db, user=attendee, event_id=coffee.id)
        tickets = sorted(t.id for t in reg.tickets)
        token = attendance_service.get_ticket_qr(
            db, ticket_id=tickets[0], actor=attendee
        )["qr_token"]
        fixture = {
            **accounts,
            "eventId": winter.id,
            "registrationId": reg.id,
            "ticket_ids": tickets,
            "freeId": coffee.id,
            "paidType": paid.id,
            "freeType": free.id,
            "fullId": full.id,
            "fullBooking": reserved.id,
            "venueId": venue.id,
            "categoryId": music.id,
        }
        for key in ("E2E_FIXTURE_PATH", "E2E_UI_FIXTURE"):
            Path(os.environ[key]).write_text(json.dumps(fixture))
        Path(os.environ["E2E_ORGANIZER_FILE"]).write_text(
            "\n".join(accounts["organizer"])
        )
        Path(os.environ["E2E_QR_FIXTURE_PATH"]).write_bytes(qr_png_bytes(token))


if __name__ == "__main__":
    main()
