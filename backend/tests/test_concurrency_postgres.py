import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from threading import Barrier

import psycopg
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401
from app.core.config import settings
from app.core.exceptions import AppError
from app.core.security import hash_password, verify_password
from app.db.base import Base
from app.db.session import get_db
from app.models.category import Category
from app.models.event import Event, EventStatus
from app.models.registration import TicketType
from app.models.ticket import Ticket
from app.models.user import User, UserRole
from app.schemas.event import EventUpdate
from app.schemas.registration import RegistrationCreate
from app.services import (
    attendance_service,
    auth_service,
    email_service,
    event_service,
    registration_service,
)
from main import app

PG_BIN = Path("/usr/lib/postgresql/18/bin")


def _init_temp_postgres() -> tuple[str, Path, subprocess.Popen]:
    tmp = Path(tempfile.mkdtemp(prefix="eventify-pg-"))
    data = tmp / "data"
    initdb = subprocess.run(
        [str(PG_BIN / "initdb"), "-D", str(data), "--auth=trust", "-U", "postgres"],
        capture_output=True,
        text=True,
        check=False,
    )
    if initdb.returncode != 0:
        pytest.skip(f"initdb unavailable: {initdb.stderr[:200]}")

    port = 55433
    proc = subprocess.Popen(
        [
            str(PG_BIN / "postgres"),
            "-D",
            str(data),
            "-k",
            str(tmp),
            "-p",
            str(port),
            "-h",
            "",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    for _ in range(50):
        try:
            with psycopg.connect(
                host=str(tmp), port=port, user="postgres", dbname="postgres"
            ) as conn:
                conn.execute("SELECT 1")
            break
        except Exception:
            if proc.poll() is not None:
                out = proc.stdout.read() if proc.stdout else ""
                pytest.skip(f"temp postgres failed to start: {out[:200]}")
            __import__("time").sleep(0.2)
    else:
        proc.terminate()
        pytest.skip("temp postgres did not become ready")

    url = f"postgresql+psycopg://postgres@/{'postgres'}?host={tmp}&port={port}"
    # SQLAlchemy URL with unix socket
    url = f"postgresql+psycopg://postgres@localhost/postgres?host={tmp}&port={port}"
    return url, tmp, proc


@pytest.fixture(scope="module")
def pg_env():
    if not (PG_BIN / "initdb").exists():
        pytest.skip("PostgreSQL binaries not available")
    url, tmp, proc = _init_temp_postgres()
    engine = create_engine(url, pool_pre_ping=True)
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    try:
        yield engine, SessionLocal
    finally:
        engine.dispose()
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except Exception:
            proc.kill()
        subprocess.run(["rm", "-rf", str(tmp)], check=False)


def _seed(SessionLocal):
    db = SessionLocal()
    try:
        org = User(
            full_name="Organizer",
            email="org@example.com",
            password_hash=hash_password("StrongPassword123"),
            role=UserRole.ORGANIZER.value,
            is_active=True,
        )
        cat = Category(name="Tech", slug="tech", description="d", is_active=True)
        db.add_all([org, cat])
        db.commit()
        db.refresh(org)
        db.refresh(cat)
        event = Event(
            organizer_id=org.id,
            category_id=cat.id,
            title="Concurrent Event",
            slug="concurrent-event",
            status=EventStatus.PUBLISHED.value,
            start_time=datetime.now(UTC) + timedelta(days=2),
            end_time=datetime.now(UTC) + timedelta(days=2, hours=2),
            registration_open_at=datetime.now(UTC) - timedelta(hours=1),
            registration_close_at=datetime.now(UTC) + timedelta(days=1),
            capacity=5,
            available_seats=5,
            is_free=True,
            base_price=Decimal("0.00"),
            currency="INR",
            is_active=True,
        )
        db.add(event)
        db.commit()
        db.refresh(event)
        tt = TicketType(
            event_id=event.id,
            name="Free",
            price=Decimal("0.00"),
            quantity=5,
            is_active=True,
        )
        db.add(tt)
        db.commit()
        db.refresh(tt)
        users = []
        for i in range(20):
            u = User(
                full_name=f"User {i}",
                email=f"user{i}@example.com",
                password_hash=hash_password("StrongPassword123"),
                role=UserRole.ATTENDEE.value,
                is_active=True,
            )
            db.add(u)
            users.append(u)
        db.commit()
        for u in users:
            db.refresh(u)
        return event.id, tt.id, [u.email for u in users]
    finally:
        db.close()


def _login(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123"},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_concurrent_registrations_do_not_oversell(pg_env):
    engine, SessionLocal = pg_env
    event_id, ticket_type_id, emails = _seed(SessionLocal)

    def override():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override

    def attempt(email: str):
        with TestClient(app) as client:
            headers = _login(client, email)
            r = client.post(
                f"/api/v1/events/{event_id}/register",
                json={"ticket_type_id": ticket_type_id, "quantity": 1},
                headers=headers,
            )
            return r.status_code

    try:
        with ThreadPoolExecutor(max_workers=10) as pool:
            results = list(pool.map(attempt, emails[:12]))
    finally:
        app.dependency_overrides.clear()

    assert results.count(201) == 5
    assert all(code in (201, 409) for code in results)

    db = SessionLocal()
    try:
        event = db.get(Event, event_id)
        assert event is not None
        assert event.available_seats == 0
        # no duplicate active registrations
        from app.models.registration import Registration, RegistrationStatus

        regs = list(
            db.scalars(
                select(Registration).where(
                    Registration.event_id == event_id,
                    Registration.status.in_(
                        [
                            RegistrationStatus.PENDING.value,
                            RegistrationStatus.CONFIRMED.value,
                        ]
                    ),
                )
            )
        )
        assert len(regs) == 5
    finally:
        db.close()


def test_only_one_concurrent_reset_can_redeem_the_same_link(pg_env):
    _, session = pg_env
    with session() as db:
        user = User(
            full_name="Password Reset",
            email="recover@example.com",
            password_hash=hash_password("OldPassword123"),
            role=UserRole.ORGANIZER.value,
        )
        db.add(user)
        db.commit()
        user_id = user.id
        token = auth_service.create_password_reset_token(user)
        refresh = auth_service.issue_token_pair(user)["refresh_token"]

    barrier = Barrier(2, timeout=10)

    def redeem(password):
        with session() as db:
            # Both identity maps already have the old password hash.
            cached = db.get(User, user_id)
            barrier.wait()
            try:
                auth_service.reset_password_with_token(db, token, password)
            except HTTPException as exc:
                assert exc.status_code == 400
                return None
            assert cached.role == UserRole.ORGANIZER.value
            return password

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(redeem, ["NewPasswordOne", "NewPasswordTwo"]))
    assert results.count(None) == 1
    with session() as db:
        stored = db.get(User, user_id)
        assert verify_password(next(filter(None, results)), stored.password_hash)
        assert auth_service.get_user_from_refresh_token(db, refresh) is None


def test_concurrent_demo_payment_and_cancellation_email_once(pg_env, monkeypatch):
    from tests.test_registrations import _create_published_event, _make_organizer

    _, session = pg_env
    with session() as db:
        organizer = _make_organizer(db, "race-organizer@example.com")
        event = _create_published_event(
            db, organizer.id, capacity=4, is_free=False, base_price="599.00"
        )
        buyer = User(
            full_name="Payment Race",
            email="payment@example.com",
            password_hash=hash_password("TestPayment123"),
        )
        db.add(buyer)
        db.commit()
        booking = registration_service.register_for_event(
            db, event_id=event.id, user=buyer, data=RegistrationCreate(quantity=2)
        )
        reg_id, event_id, user_id = booking.id, event.id, buyer.id

    messages = []
    outbox = email_service.DeliveryQueue()
    monkeypatch.setattr(email_service, "outbox", outbox)
    monkeypatch.setattr(email_service, "_send_smtp", messages.append)
    monkeypatch.setattr(settings, "email_provider", "smtp")
    barrier = Barrier(2, timeout=10)

    def transition(pay):
        with session() as db:
            actor = db.get(User, user_id)
            barrier.wait()
            if pay:
                reg = registration_service.pay_demo_registration(
                    db, registration_id=reg_id, actor=actor, outcome="success"
                )
            else:
                reg = registration_service.cancel_registration(
                    db, registration_id=reg_id, actor=actor
                )
            return reg.status

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            assert list(pool.map(transition, [True, True])) == ["confirmed"] * 2
            assert list(pool.map(transition, [False, False])) == ["cancelled"] * 2
    finally:
        outbox.shutdown()
    assert [msg["Subject"] for msg in messages] == [
        "Booking confirmed — Test Event",
        "Booking cancelled — Test Event",
    ]
    with session() as db:
        assert db.get(Event, event_id).available_seats == 4
        tickets = db.scalars(select(Ticket).where(Ticket.registration_id == reg_id))
        assert [ticket.status for ticket in tickets] == ["void", "void"]


def test_capacity_edit_preserves_seats_booked_in_another_session(pg_env):
    from tests.test_registrations import (
        _create_category,
        _create_published_event,
        _make_organizer,
    )

    _, session = pg_env
    with session() as editor:
        host = _make_organizer(editor, "capacity@example.com")
        category = _create_category(editor, "Capacity")
        event = _create_published_event(
            editor, host.id, capacity=5, category_id=category.id
        )
        with session() as buyer:
            guest = User(
                full_name="Guest",
                email="capacity-guest@example.com",
                password_hash=hash_password("TestBooking123"),
            )
            buyer.add(guest)
            buyer.commit()
            registration_service.register_for_event(
                buyer,
                event_id=event.id,
                user=guest,
                data=RegistrationCreate(quantity=2),
            )
        # The editor still has a stale, fully available Event in its identity map.
        assert event.available_seats == 5
        updated = event_service.update_event(
            editor, event_id=event.id, user=host, data=EventUpdate(capacity=6)
        )
        assert updated.available_seats == 4


@pytest.mark.parametrize("other_action", ["manual", "cancel"])
def test_admission_and_competing_booking_change_are_exclusive(pg_env, other_action):
    from tests.test_registrations import (
        _create_category,
        _create_published_event,
        _make_organizer,
    )

    _, session = pg_env
    with session() as db:
        host = _make_organizer(db, f"host-{other_action}@example.com")
        category = _create_category(db, f"Admission {other_action}")
        event = _create_published_event(
            db, host.id, capacity=1, category_id=category.id
        )
        event.start_time = datetime.now(UTC) + timedelta(minutes=30)
        event.registration_close_at = event.start_time
        guest = User(
            full_name="Admission test",
            email=f"guest-{other_action}@example.com",
            password_hash=hash_password("TestAdmission123"),
        )
        db.add(guest)
        db.commit()
        booking = registration_service.register_for_event(
            db, event_id=event.id, user=guest, data=RegistrationCreate(quantity=1)
        )
        ticket_id = booking.tickets[0].id
        token = attendance_service.get_ticket_qr(db, ticket_id=ticket_id, actor=guest)

    barrier = Barrier(2, timeout=10)

    def attempt(action):
        with session() as db:
            actor = db.get(User, guest.id if action == "cancel" else host.id)
            barrier.wait()
            try:
                if action == "qr":
                    attendance_service.check_in_ticket(
                        db, event_id=event.id, token=token["qr_token"], actor=actor
                    )
                elif action == "manual":
                    attendance_service.manual_check_in(
                        db, event_id=event.id, ticket_id=ticket_id, actor=actor
                    )
                else:
                    registration_service.cancel_registration(
                        db, registration_id=booking.id, actor=actor
                    )
            except AppError as exc:
                return exc.status_code
            return 200

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(attempt, ["qr", other_action]))
    assert sorted(outcomes) == [200, 409]
    cancelled = other_action == "cancel" and outcomes[1] == 200
    with session() as db:
        rows = attendance_service.list_attendance(db, event_id=event.id, actor=host)
        assert len(rows) == (0 if cancelled else 1)
        assert db.get(Event, event.id).available_seats == (1 if cancelled else 0)
        expected_status = "void" if cancelled else "checked_in"
        assert db.get(Ticket, ticket_id).status == expected_status
