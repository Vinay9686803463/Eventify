from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.models.category import Category
from app.models.event import Event, EventStatus
from app.models.registration import Registration, TicketType
from app.models.ticket import Ticket
from app.models.user import User, UserRole


def _make_admin(db_session, email="admin@example.com"):
    # create via direct DB for tests
    from app.core.security import hash_password

    user = User(
        full_name="Admin User",
        email=email,
        password_hash=hash_password("StrongPassword123"),
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def _make_organizer(db_session, email="org@example.com"):
    from app.core.security import hash_password

    user = User(
        full_name="Organizer User",
        email=email,
        password_hash=hash_password("StrongPassword123"),
        role=UserRole.ORGANIZER.value,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def _auth_headers(client, email, password="StrongPassword123"):
    resp = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _create_category(db_session, name="General"):
    category = Category(
        name=name,
        slug=f"{name.lower().replace(' ', '-')}-{datetime.now(UTC).timestamp()}",
        description="Test category",
        is_active=True,
    )
    db_session.add(category)
    db_session.commit()
    db_session.refresh(category)
    return category


def _create_published_event(
    db_session,
    organizer_id,
    *,
    capacity=10,
    is_free=True,
    base_price="0.00",
    category_id=None,
):
    now = datetime.now(UTC)
    if category_id is None:
        category_id = _create_category(db_session).id
    event = Event(
        organizer_id=organizer_id,
        category_id=category_id,
        title="Test Event",
        slug=f"test-event-{now.timestamp()}",
        description="Desc",
        status=EventStatus.PUBLISHED.value,
        start_time=now + timedelta(days=2),
        end_time=now + timedelta(days=2, hours=2),
        registration_open_at=now - timedelta(hours=1),
        registration_close_at=now + timedelta(days=1),
        capacity=capacity,
        available_seats=capacity,
        is_free=is_free,
        base_price=Decimal(base_price),
        is_active=True,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def _create_ticket_type(
    db_session, event_id, *, name="General", price="0.00", quantity=10
):
    tt = TicketType(
        event_id=event_id,
        name=name,
        description="desc",
        price=Decimal(price),
        quantity=quantity,
        is_active=True,
    )
    db_session.add(tt)
    db_session.commit()
    db_session.refresh(tt)
    return tt


def test_register_free_event_creates_confirmed_registration_and_ticket(
    client, db_session, register
):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=5, is_free=True)
    _create_ticket_type(db_session, event.id, name="Free", price="0.00", quantity=5)

    register(email="att@example.com")
    headers = _auth_headers(client, "att@example.com")

    # get ticket type
    tts = client.get(f"/api/v1/events/{event.id}/ticket-types")
    assert tts.status_code == 200
    tt_id = tts.json()[0]["id"]

    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt_id, "quantity": 1},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["status"] == "confirmed"
    assert data["quantity"] == 1
    assert Decimal(str(data["total_amount"])) == Decimal("0.00")
    assert len(data["tickets"]) == 1
    assert data["tickets"][0]["status"] == "issued"
    assert data["registration_number"].startswith("REG-")

    # seats reduced
    db_session.refresh(event)
    assert event.available_seats == 4


def test_duplicate_registration_rejected(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=5)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=5
    )
    register(email="dup@example.com")
    headers = _auth_headers(client, "dup@example.com")

    r1 = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=headers,
    )
    assert r1.status_code == 201
    r2 = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=headers,
    )
    assert r2.status_code == 409
    assert r2.json()["code"] == "conflict"


def test_capacity_limit_prevents_overbooking(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=1)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=1
    )

    register(email="u1@example.com")
    register(email="u2@example.com")
    h1 = _auth_headers(client, "u1@example.com")
    h2 = _auth_headers(client, "u2@example.com")

    r1 = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=h1,
    )
    r2 = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=h2,
    )
    assert r1.status_code == 201
    assert r2.status_code == 409
    assert (
        "sold out" in r2.json()["detail"].lower()
        or "not available" in r2.json()["detail"].lower()
    )


def test_paid_registration_is_pending_and_no_ticket_issued(
    client, db_session, register
):
    org = _make_organizer(db_session)
    event = _create_published_event(
        db_session, org.id, capacity=5, is_free=False, base_price="100.00"
    )
    tt = _create_ticket_type(
        db_session, event.id, name="Paid", price="100.00", quantity=5
    )
    register(email="payer@example.com")
    headers = _auth_headers(client, "payer@example.com")

    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 2},
        headers=headers,
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["status"] == "pending"
    assert Decimal(str(data["total_amount"])) == Decimal("200.00")
    assert data["tickets"] == []
    assert data["expires_at"] is not None

    # no tickets in db
    tickets = db_session.scalars(select(Ticket)).all()
    assert tickets == []


def test_cancel_registration_releases_seats(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=2)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=2
    )
    register(email="c1@example.com")
    headers = _auth_headers(client, "c1@example.com")

    reg = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=headers,
    ).json()
    db_session.refresh(event)
    assert event.available_seats == 1

    cancel = client.post(f"/api/v1/registrations/{reg['id']}/cancel", headers=headers)
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "cancelled"

    db_session.refresh(event)
    assert event.available_seats == 2


def test_waitlist_join_and_leave(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=1)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=1
    )

    register(email="w1@example.com")
    register(email="w2@example.com")
    h1 = _auth_headers(client, "w1@example.com")
    h2 = _auth_headers(client, "w2@example.com")

    # fill event
    r = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=h1,
    )
    assert r.status_code == 201

    # join waitlist
    w = client.post(f"/api/v1/events/{event.id}/waitlist", headers=h2)
    assert w.status_code == 201
    assert w.json()["status"] == "waiting"

    # duplicate waitlist
    w2 = client.post(f"/api/v1/events/{event.id}/waitlist", headers=h2)
    assert w2.status_code == 409

    # leave
    d = client.delete(f"/api/v1/events/{event.id}/waitlist", headers=h2)
    assert d.status_code == 200

    # can rejoin
    w3 = client.post(f"/api/v1/events/{event.id}/waitlist", headers=h2)
    assert w3.status_code == 201


def test_ticket_type_visibility_for_drafts_and_inactive_types(client, db_session):
    org = _make_organizer(db_session)
    other = _make_organizer(db_session, "other@example.com")
    event = _create_published_event(db_session, org.id)
    ticket = _create_ticket_type(db_session, event.id)
    event.status = "draft"
    ticket.is_active = False
    db_session.commit()
    owner = _auth_headers(client, org.email)
    outsider = _auth_headers(client, other.email)
    path = f"/api/v1/events/{event.id}/ticket-types"
    all_types = f"{path}?include_inactive=true"
    assert client.get(path).status_code == 404
    assert client.get(all_types, headers=outsider).status_code == 404
    assert client.get(all_types, headers=owner).status_code == 200
    assert client.post(f"/api/v1/events/{event.id}/publish", headers=owner).is_success
    assert client.get(path).json() == []
    assert client.get(all_types).status_code == 403
    assert client.get(all_types, headers=outsider).status_code == 403
    assert client.get(all_types, headers=owner).json()[0]["id"] == ticket.id
    org.role = UserRole.ATTENDEE.value
    db_session.commit()
    assert client.get(all_types, headers=owner).status_code == 403
    event.is_active = False
    db_session.commit()
    assert client.get(path).status_code == 404


def test_cancellation_promotes_a_returning_waitlisted_attendee(
    client, db_session, register
):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=1)
    register(email="returning@example.com")
    register(email="other@example.com")
    first = _auth_headers(client, "returning@example.com")
    second = _auth_headers(client, "other@example.com")
    path = f"/api/v1/events/{event.id}"
    original = client.post(f"{path}/register", json={}, headers=first).json()
    cancel = "/api/v1/registrations/{}/cancel"
    assert client.post(cancel.format(original["id"]), headers=first).is_success
    other = client.post(f"{path}/register", json={}, headers=second).json()
    assert client.post(f"{path}/waitlist", headers=first).status_code == 201
    assert client.post(cancel.format(other["id"]), headers=second).is_success
    (promoted,) = client.get("/api/v1/registrations/me", headers=first).json()
    assert promoted["status"] == "confirmed"
    assert promoted["registration_number"] != original["registration_number"]
    assert [t["status"] for t in promoted["tickets"]] == ["issued"]
    assert client.get(f"{path}/availability").json()["available_seats"] == 0


def test_expired_payment_attempt_offers_seat_to_waitlist(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(
        db_session, org.id, capacity=1, is_free=False, base_price="150"
    )
    register(email="first@example.com")
    register(email="second@example.com")
    first = _auth_headers(client, "first@example.com")
    second = _auth_headers(client, "second@example.com")
    path = f"/api/v1/events/{event.id}"
    pending = client.post(f"{path}/register", json={}, headers=first).json()
    assert client.post(f"{path}/waitlist", headers=second).status_code == 201
    reservation = db_session.get(Registration, pending["id"])
    reservation.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db_session.commit()
    late = client.post(
        f"/api/v1/registrations/{pending['id']}/payment-demo",
        json={"outcome": "success"},
        headers=first,
    )
    assert late.status_code == 409
    assert db_session.get(Registration, pending["id"]).status == "expired"
    assert client.get("/api/v1/tickets/me", headers=first).json() == []
    bookings = client.get("/api/v1/registrations/me", headers=second).json()
    assert [r["status"] for r in bookings] == ["pending"]
    assert client.get(f"{path}/availability").json()["available_seats"] == 0


def test_ticket_ownership_and_organizer_access(client, db_session, register):
    org = _make_organizer(db_session, email="org2@example.com")
    _make_organizer(db_session, email="org3@example.com")
    event = _create_published_event(db_session, org.id, capacity=5)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=5
    )

    register(email="owner@example.com")
    register(email="stranger@example.com")
    owner_h = _auth_headers(client, "owner@example.com")
    stranger_h = _auth_headers(client, "stranger@example.com")
    org_h = _auth_headers(client, "org2@example.com")
    other_org_h = _auth_headers(client, "org3@example.com")

    reg = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=owner_h,
    ).json()
    ticket_id = reg["tickets"][0]["id"]

    # owner can see
    ok = client.get(f"/api/v1/tickets/{ticket_id}", headers=owner_h)
    assert ok.status_code == 200

    # stranger cannot
    no = client.get(f"/api/v1/tickets/{ticket_id}", headers=stranger_h)
    assert no.status_code == 403

    # event organizer can see
    org_ok = client.get(f"/api/v1/tickets/{ticket_id}", headers=org_h)
    assert org_ok.status_code == 200

    # other organizer cannot
    other_no = client.get(f"/api/v1/tickets/{ticket_id}", headers=other_org_h)
    assert other_no.status_code == 403

    # organizer registrations list
    regs = client.get(
        f"/api/v1/organizer/events/{event.id}/registrations", headers=org_h
    )
    assert regs.status_code == 200
    assert len(regs.json()) == 1

    # stranger/other organizer cannot list event registrations
    denied = client.get(
        f"/api/v1/organizer/events/{event.id}/registrations", headers=other_org_h
    )
    assert denied.status_code == 403


def test_admin_can_access_registrations(client, db_session, register):
    org = _make_organizer(db_session, email="org4@example.com")
    _make_admin(db_session, email="admin2@example.com")
    event = _create_published_event(db_session, org.id, capacity=5)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=5
    )
    register(email="uadmincase@example.com")
    user_h = _auth_headers(client, "uadmincase@example.com")
    admin_h = _auth_headers(client, "admin2@example.com")

    reg = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=user_h,
    ).json()
    got = client.get(f"/api/v1/registrations/{reg['id']}", headers=admin_h)
    assert got.status_code == 200
    assert got.json()["id"] == reg["id"]


def test_registration_rejected_when_closed(client, db_session, register):
    org = _make_organizer(db_session)
    now = datetime.now(UTC)
    category = _create_category(db_session, name="Closed")
    event = Event(
        organizer_id=org.id,
        category_id=category.id,
        title="Closed Event",
        slug=f"closed-{now.timestamp()}",
        status=EventStatus.PUBLISHED.value,
        start_time=now + timedelta(days=2),
        end_time=now + timedelta(days=3),
        registration_open_at=now - timedelta(days=2),
        registration_close_at=now - timedelta(hours=1),
        capacity=10,
        available_seats=10,
        is_free=True,
        base_price=Decimal("0.00"),
        is_active=True,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    tt = _create_ticket_type(db_session, event.id)
    register(email="late@example.com")
    headers = _auth_headers(client, "late@example.com")

    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=headers,
    )
    assert resp.status_code == 409


def test_availability_endpoint(client, db_session):
    org = _make_organizer(db_session, email="orgavail@example.com")
    event = _create_published_event(db_session, org.id, capacity=10)
    resp = client.get(f"/api/v1/events/{event.id}/availability")
    assert resp.status_code == 200
    data = resp.json()
    assert data["event_id"] == event.id
    assert data["capacity"] == 10
    assert data["available_seats"] == 10
    assert data["is_registration_open"] is True


def test_my_registrations_includes_event_summary_fields(client, db_session, register):
    from app.models.venue import Venue

    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=5, is_free=True)
    event.venue = Venue(
        name="Test Hall", address="1 Main Rd", city="Pune", country="India", capacity=10
    )
    db_session.commit()
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=5
    )
    register(email="regsummary@example.com")
    headers = _auth_headers(client, "regsummary@example.com")
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    mine = client.get("/api/v1/registrations/me", headers=headers)
    assert mine.status_code == 200
    row = mine.json()[0]
    assert row["event_title"] == "Test Event"
    assert row["event_start_time"] is not None
    assert row["event_location"] == "Test Hall, Pune"
    detail = client.get(f"/api/v1/registrations/{row['id']}", headers=headers)
    assert detail.status_code == 200
    for key in ("event_title", "event_start_time", "event_end_time", "event_location"):
        assert detail.json()[key] == row[key]
    tickets = client.get("/api/v1/tickets/me", headers=headers)
    assert tickets.json()[0]["event_title"] == row["event_title"]
    dashboard = client.get("/api/v1/attendee/dashboard", headers=headers)
    assert dashboard.json()["recent_registrations"][0]["event"]["venue"] == {
        "name": "Test Hall",
        "city": "Pune",
    }
    register(email="other@example.com")
    other = _auth_headers(client, "other@example.com")
    assert client.get(detail.request.url.path, headers=other).status_code == 403


def test_attendee_dashboard_summary_scoped_counts(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=5, is_free=True)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=5
    )
    register(email="dashsummary@example.com")
    headers = _auth_headers(client, "dashsummary@example.com")
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    dash = client.get("/api/v1/attendee/dashboard", headers=headers)
    assert dash.status_code == 200, dash.text
    data = dash.json()
    assert data["stats"]["registrations"] == 1
    assert data["stats"]["tickets"] == 1
    assert data["stats"]["upcoming_events"] == 1
    assert data["recent_registrations"][0]["event"]["title"] == "Test Event"
    # Unauthenticated must be rejected
    assert client.get("/api/v1/attendee/dashboard").status_code == 401


def test_dashboard_excludes_cancelled_bookings_and_events(client, db_session, register):
    org = _make_organizer(db_session)
    register(email="history@example.com")
    attendee = _auth_headers(client, "history@example.com")
    host = _auth_headers(client, org.email)
    category = _create_category(db_session)
    for cancel_event in (False, True):
        event = _create_published_event(db_session, org.id, category_id=category.id)
        tt = _create_ticket_type(db_session, event.id)
        booking = client.post(
            f"/api/v1/events/{event.id}/register",
            json={"ticket_type_id": tt.id, "quantity": 2},
            headers=attendee,
        )
        assert booking.status_code == 201
        if cancel_event:
            path = f"/api/v1/events/{event.id}/cancel"
        else:
            path = f"/api/v1/registrations/{booking.json()['id']}/cancel"
        assert client.post(path, headers=host if cancel_event else attendee).is_success

    data = client.get("/api/v1/attendee/dashboard", headers=attendee).json()
    assert data["stats"]["registrations"] == 2  # history remains available
    assert data["stats"]["upcoming_events"] == 0
    assert data["stats"]["tickets"] == 0
    assert data["upcoming_registrations"] == []


def test_next_booking_can_be_outside_recent_history(client, db_session, register):
    org = _make_organizer(db_session)
    category = _create_category(db_session)
    register(email="upcoming@example.com")
    headers = _auth_headers(client, "upcoming@example.com")
    ids = []
    for i in range(6):
        event = _create_published_event(db_session, org.id, category_id=category.id)
        event.start_time += timedelta(days=i)
        event.end_time += timedelta(days=i)
        tt = _create_ticket_type(db_session, event.id)
        booking = client.post(
            f"/api/v1/events/{event.id}/register",
            json={"ticket_type_id": tt.id},
            headers=headers,
        )
        assert booking.status_code == 201
        ids.append(booking.json()["id"])
    dashboard = client.get("/api/v1/attendee/dashboard", headers=headers).json()
    assert dashboard["stats"]["upcoming_events"] == 6
    assert [r["id"] for r in dashboard["upcoming_registrations"]] == ids[:4]
    assert [r["id"] for r in dashboard["recent_registrations"]] == ids[:0:-1]


def test_managed_event_totals_are_private_and_confirmed_only(
    client, db_session, register
):
    org = _make_organizer(db_session)
    other = _make_organizer(db_session, "other-host@example.com")
    event = _create_published_event(
        db_session, org.id, is_free=False, base_price="12.50"
    )
    tt = _create_ticket_type(db_session, event.id, price="12.50")
    _create_published_event(db_session, other.id, category_id=event.category_id)
    for outcome in ("success", "failed", "pending"):
        email = f"{outcome}@example.com"
        register(email=email)
        attendee = _auth_headers(client, email)
        booking = client.post(
            f"/api/v1/events/{event.id}/register",
            json={"ticket_type_id": tt.id, "quantity": 2},
            headers=attendee,
        )
        assert booking.status_code == 201
        if outcome != "pending":
            assert client.post(
                f"/api/v1/registrations/{booking.json()['id']}/payment-demo",
                json={"outcome": outcome},
                headers=attendee,
            ).is_success

    path = "/api/v1/organizer/events"
    assert client.get(path, headers=attendee).status_code == 403
    owner = client.get(path, headers=_auth_headers(client, org.email)).json()
    assert owner["total"] == 1
    assert owner["items"][0]["registration_count"] == 3
    assert Decimal(owner["items"][0]["confirmed_revenue"]) == Decimal("25")
    other_page = client.get(path, headers=_auth_headers(client, other.email)).json()
    assert other_page["items"][0]["registration_count"] == 0
    assert Decimal(other_page["items"][0]["confirmed_revenue"]) == 0
    for row in client.get("/api/v1/events").json()["items"]:
        assert "confirmed_revenue" not in row and "registration_count" not in row
