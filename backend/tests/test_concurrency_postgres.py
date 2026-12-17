import os
import subprocess
import sys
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
from sqlalchemy import event as orm_event
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401
from app.core.config import settings
from app.core.exceptions import AppError
from app.core.security import hash_password, verify_password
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


@pytest.fixture(scope="module")
def clean_pg_environment():
    with pytest.MonkeyPatch.context() as isolated:
        for name in list(os.environ):
            if name.startswith("PG"):
                isolated.delenv(name)
        yield


@pytest.fixture(scope="module")
def pg_cluster(clean_pg_environment):
    """Require real PostgreSQL, including on CI. A private socket isolates the port."""
    pg = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
    with tempfile.TemporaryDirectory(prefix="eventify-pg-") as directory:
        tmp = Path(directory)
        data = tmp / "data"
        subprocess.run(
            [
                pg / "initdb",
                "-D",
                data,
                "-A",
                "trust",
                "-U",
                "postgres",
                "--no-locale",
                "-E",
                "UTF8",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        with (data / "postgresql.conf").open("a") as config:
            config.write(
                f"\nlisten_addresses=''\nunix_socket_directories='{tmp}'\nport=55433\n"
            )
        ctl = [pg / "pg_ctl", "-D", data, "-w"]
        try:
            subprocess.run([*ctl, "-l", tmp / "pg.log", "start"], check=True)
            assert (tmp / ".s.PGSQL.55433").is_socket()
            _migrate(tmp, "postgres", "upgrade", "head")
            yield pg, tmp
        finally:
            if (data / "postmaster.pid").exists():
                subprocess.run([*ctl, "-m", "fast", "stop"], check=True)


def _migrate(tmp, name, *operation):
    url = f"postgresql+psycopg://postgres@/{name}?host={tmp}&port=55433"
    subprocess.run(
        [sys.executable, "-m", "alembic", *operation],
        cwd=Path(__file__).resolve().parents[1],
        env={**os.environ, "DATABASE_URL": url, "PGHOSTADDR": ""},
        check=True,
    )
    return url


@pytest.fixture()
def pg_env(pg_cluster):
    # Do not let a successful transaction in one race pre-seed another.
    pg, tmp = pg_cluster
    args = ["-h", tmp, "-p", "55433", "-U", "postgres"]
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    subprocess.run(
        [pg / "createdb", *args, "-T", "postgres", "scenario"], env=env, check=True
    )
    url = f"postgresql+psycopg://postgres@/scenario?host={tmp}&port=55433"
    engine = create_engine(url, pool_pre_ping=True)
    try:
        yield engine, sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    finally:
        engine.dispose()
        subprocess.run([pg / "dropdb", *args, "scenario"], env=env, check=True)


def test_upgrade_existing_users_and_restore_backup(pg_cluster):
    pg, tmp = pg_cluster
    args = ["-h", tmp, "-p", "55433", "-U", "postgres"]
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    for name in ("previous", "restored"):
        subprocess.run([pg / "createdb", *args, name], env=env, check=True)
    _migrate(tmp, "previous", "upgrade", "d1e2f3a4b5c6")

    def connect(name):
        return psycopg.connect(
            host=str(tmp), port=55433, user="postgres", dbname=name, hostaddr=""
        )

    with connect("previous") as db:
        db.execute(
            "INSERT INTO users(full_name, email, password_hash, role) "
            "VALUES ('Existing', 'prior@example.com', 'sentinel', 'organizer')"
        )
    _migrate(tmp, "previous", "upgrade", "head")
    _migrate(tmp, "previous", "check")
    dump = tmp / "test.dump"
    subprocess.run(
        [pg / "pg_dump", *args, "-Fc", "-f", dump, "previous"], env=env, check=True
    )
    subprocess.run(
        [pg / "pg_restore", *args, "--exit-on-error", "-d", "restored", dump],
        env=env,
        check=True,
    )
    for name in ("previous", "restored"):
        with connect(name) as db:
            assert db.execute("SELECT version_num FROM alembic_version").fetchall() == [
                ("f1a2b3c4d5e6",)
            ]
            assert db.execute(
                "SELECT role, password_hash, is_active, email_verified, "
                "email_verified_at "
                "FROM users WHERE email='prior@example.com'"
            ).fetchall() == [("organizer", "sentinel", True, False, None)]


def test_review_listing_does_not_query_per_author(pg_env):
    from app.models.review import Review
    from tests.test_registrations import (
        _create_published_event,
        _make_organizer,
    )

    engine, session = pg_env
    with session() as db:
        host = _make_organizer(db, "host-reviews@example.com")
        event = _create_published_event(db, host.id, capacity=30)
        for idx in range(30):
            user = User(
                full_name=f"Reviewer {idx}",
                email=f"review-{idx}@example.com",
                password_hash=host.password_hash,
            )
            db.add(user)
            db.flush()
            registration_service.register_for_event(
                db,
                user=user,
                event_id=event.id,
                data=RegistrationCreate(),
            )
            db.add(Review(user_id=user.id, event_id=event.id, rating=5))
        db.commit()

    def override():
        with session() as db:
            yield db

    statements = []

    def count(_conn, _cursor, statement, *_):
        if statement.startswith("SELECT"):
            statements.append(statement)

    app.dependency_overrides[get_db] = override
    orm_event.listen(engine, "before_cursor_execute", count)
    try:
        with TestClient(app) as client:
            response = client.get(f"/api/v1/events/{event.id}/reviews")
            assert response.status_code == 200
            assert {r["user_name"] for r in response.json()} == {
                f"Reviewer {idx}" for idx in range(30)
            }
            assert len(statements) <= 2
    finally:
        orm_event.remove(engine, "before_cursor_execute", count)
        app.dependency_overrides.clear()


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


def test_concurrent_favorites_are_idempotent(pg_env):
    from app.models.favorite import Favorite
    from app.services import user_features_service
    from tests.test_registrations import _create_published_event, _make_organizer

    _, session = pg_env
    with session() as db:
        host = _make_organizer(db)
        event = _create_published_event(db, host.id)
        user = User(
            full_name="Reader",
            email="reader@example.com",
            password_hash=host.password_hash,
        )
        db.add(user)
        db.commit()
    barrier = Barrier(4, timeout=10)

    def save(_):
        with session() as db:
            reader = db.get(User, user.id)
            barrier.wait()
            return user_features_service.add_favorite(
                db, user=reader, event_id=event.id
            )["id"]

    with ThreadPoolExecutor(max_workers=4) as pool:
        ids = list(pool.map(save, range(4)))
    with session() as db:
        assert ids == [db.scalars(select(Favorite.id)).one()] * 4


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
