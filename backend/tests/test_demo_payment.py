"""Demo-payment booking flow: success, failure, idempotency, permissions."""

from sqlalchemy import func, select

from app.models.event import Event
from app.models.ticket import Ticket


def _setup_paid_event(client, db_session, register, login):
    from tests.test_registrations import (
        _auth_headers,
        _create_published_event,
        _create_ticket_type,
        _make_organizer,
    )

    org = _make_organizer(db_session)
    event = _create_published_event(
        db_session, org.id, capacity=100, is_free=False, base_price="599.00"
    )
    tt = _create_ticket_type(
        db_session, event.id, name="General Admission", price="599.00", quantity=100
    )

    resp = register(email="buyer@example.com")
    assert resp.status_code == 201, resp.text
    buyer_h = _auth_headers(client, "buyer@example.com")
    org_h = _auth_headers(client, "org@example.com")
    return org, event, tt, buyer_h, org_h


def _register_paid(client, event_id, ticket_type_id, headers, quantity=2):
    resp = client.post(
        f"/api/v1/events/{event_id}/register",
        json={"ticket_type_id": ticket_type_id, "quantity": quantity},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def _available(db_session, event_id):
    db_session.expire_all()
    return db_session.get(Event, event_id).available_seats


def test_demo_payment_success_confirms_once_and_issues_unique_tickets(
    client, db_session, register, login
):
    org, event, tt, buyer_h, org_h = _setup_paid_event(
        client, db_session, register, login
    )

    reg = _register_paid(client, event.id, tt.id, buyer_h, quantity=2)
    assert reg["status"] == "pending"
    assert float(reg["total_amount"]) == 1198.00
    assert reg["tickets"] == []
    assert _available(db_session, event.id) == 98

    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "success"},
        headers=buyer_h,
    )
    assert resp.status_code == 200, resp.text
    paid = resp.json()
    assert paid["status"] == "confirmed"
    assert len(paid["tickets"]) == 2
    numbers = [t["ticket_number"] for t in paid["tickets"]]
    assert len(set(numbers)) == 2
    # Inventory reserved once at registration; payment does not decrement again.
    assert _available(db_session, event.id) == 98

    # Idempotent retry: still confirmed, still exactly two tickets.
    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "success"},
        headers=buyer_h,
    )
    assert resp.status_code == 200, resp.text
    assert len(resp.json()["tickets"]) == 2
    assert _available(db_session, event.id) == 98

    # A later "failed" outcome cannot undo a confirmed booking.
    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "failed"},
        headers=buyer_h,
    )
    assert resp.status_code == 409, resp.text

    ticket_count = db_session.scalar(
        select(func.count())
        .select_from(Ticket)
        .where(Ticket.registration_id == reg["id"], Ticket.status != "void")
    )
    assert ticket_count == 2


def test_demo_payment_failure_cancels_and_releases_inventory(
    client, db_session, register, login
):
    org, event, tt, buyer_h, org_h = _setup_paid_event(
        client, db_session, register, login
    )

    reg = _register_paid(client, event.id, tt.id, buyer_h, quantity=3)
    assert _available(db_session, event.id) == 97

    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "failed"},
        headers=buyer_h,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "cancelled"
    assert resp.json()["tickets"] == []
    assert _available(db_session, event.id) == 100

    # No tickets were ever issued for the failed payment.
    issued = db_session.scalar(
        select(func.count())
        .select_from(Ticket)
        .where(Ticket.registration_id == reg["id"])
    )
    assert issued == 0

    # Idempotent: repeating the failed outcome returns the cancelled booking.
    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "cancelled"},
        headers=buyer_h,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "cancelled"
    assert _available(db_session, event.id) == 100


def test_demo_payment_requires_owner(client, db_session, register, login):
    org, event, tt, buyer_h, org_h = _setup_paid_event(
        client, db_session, register, login
    )
    reg = _register_paid(client, event.id, tt.id, buyer_h, quantity=1)

    register(email="stranger@example.com")
    stranger_h = {
        "Authorization": "Bearer "
        + client.post(
            "/api/v1/auth/login",
            json={"email": "stranger@example.com", "password": "StrongPassword123"},
        ).json()["access_token"]
    }
    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "success"},
        headers=stranger_h,
    )
    assert resp.status_code == 403, resp.text

    # Unauthenticated requests are rejected too.
    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "success"},
    )
    assert resp.status_code == 401, resp.text


def test_moderated_event_does_not_issue_tickets_for_a_pending_payment(
    client, db_session, register, login
):
    from tests.test_registrations import _auth_headers, _make_admin

    _, event, tt, buyer, _ = _setup_paid_event(client, db_session, register, login)
    admin = _auth_headers(client, _make_admin(db_session).email)
    booking = _register_paid(client, event.id, tt.id, buyer)
    assert client.patch(
        f"/api/v1/events/{event.id}/status", json={"status": "completed"}, headers=admin
    ).is_success
    response = client.post(
        f"/api/v1/registrations/{booking['id']}/payment-demo",
        json={"outcome": "success"},
        headers=buyer,
    )
    assert response.status_code == 409
    assert client.get("/api/v1/tickets/me", headers=buyer).json() == []


def test_ticket_allocation_cannot_shrink_below_reservations(
    client, db_session, register, login
):
    _, event, tt, buyer, owner = _setup_paid_event(client, db_session, register, login)
    booking = _register_paid(client, event.id, tt.id, buyer)
    path = f"/api/v1/events/{event.id}/ticket-types/{tt.id}"
    assert client.patch(path, json={"quantity": 1}, headers=owner).status_code == 409
    assert client.post(
        f"/api/v1/registrations/{booking['id']}/cancel", headers=buyer
    ).is_success
    assert client.patch(path, json={"quantity": 1}, headers=owner).is_success
