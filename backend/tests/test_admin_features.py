"""Admin payments pagination/filters, last-admin guard, banner URL rules."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.models.registration import Registration, RegistrationStatus
from tests.test_registrations import (
    _auth_headers,
    _create_published_event,
    _create_ticket_type,
    _make_admin,
    _make_organizer,
)


def _seed_paid_registrations(db_session, client, register):
    org = _make_organizer(db_session)
    event = _create_published_event(
        db_session, org.id, capacity=100, is_free=False, base_price="100.00"
    )
    tt = _create_ticket_type(
        db_session, event.id, name="General", price="100.00", quantity=100
    )
    ids = []
    headers_by_index = []
    for qty in (1, 2, 3):
        email = f"payer{qty}@example.com"
        register(email=email)
        payer_h = _auth_headers(client, email)
        headers_by_index.append(payer_h)
        resp = client.post(
            f"/api/v1/events/{event.id}/register",
            json={"ticket_type_id": tt.id, "quantity": qty},
            headers=payer_h,
        )
        assert resp.status_code == 201, resp.text
        ids.append(resp.json()["id"])
    # Confirm the first two via demo payment; leave the third pending.
    for reg_id, payer_h in zip(ids[:2], headers_by_index[:2], strict=True):
        resp = client.post(
            f"/api/v1/registrations/{reg_id}/payment-demo",
            json={"outcome": "success"},
            headers=payer_h,
        )
        assert resp.status_code == 200, resp.text
    return org, event, ids, headers_by_index[0]


def test_admin_payments_pagination_and_revenue(client, db_session, register):
    admin = _make_admin(db_session)
    _ = admin
    org, event, ids, payer_h = _seed_paid_registrations(db_session, client, register)
    admin_h = _auth_headers(client, "admin@example.com")

    # Non-admins cannot access the payments API.
    resp = client.get("/api/v1/admin/payments", headers=payer_h)
    assert resp.status_code == 403, resp.text

    resp = client.get("/api/v1/admin/payments?page=1&page_size=2", headers=admin_h)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["total"] == 3
    assert body["pages"] == 2
    assert len(body["items"]) == 2
    # Revenue counts CONFIRMED only: 100*1 + 100*2 = 300 (pending 300 excluded).
    assert Decimal(str(body["revenue_total"])) == Decimal("300.00")

    resp = client.get(
        f"/api/v1/admin/payments?event_id={event.id}&status=pending",
        headers=admin_h,
    )
    body = resp.json()
    assert body["total"] == 1
    assert body["items"][0]["status"] == "pending"
    assert Decimal(str(body["revenue_total"])) == Decimal("0")

    resp = client.get("/api/v1/admin/payments?search=Test%20Event", headers=admin_h)
    assert resp.json()["total"] == 3

    resp = client.get("/api/v1/admin/payments?search=no-such-thing", headers=admin_h)
    assert resp.json()["total"] == 0
    assert Decimal(str(resp.json()["revenue_total"])) == Decimal("0")

    now = datetime.now(UTC)
    resp = client.get(
        "/api/v1/admin/payments",
        params={
            "date_from": (now - timedelta(days=1)).isoformat(),
            "date_to": (now + timedelta(days=1)).isoformat(),
        },
        headers=admin_h,
    )
    assert resp.json()["total"] == 3
    resp = client.get(
        "/api/v1/admin/payments",
        params={"date_to": (now - timedelta(days=1)).isoformat()},
        headers=admin_h,
    )
    assert resp.json()["total"] == 0


def test_second_admin_can_be_demoted_but_self_cannot(client, db_session, register):
    admin_a = _make_admin(db_session, email="admin-a@example.com")
    admin_b = _make_admin(db_session, email="admin-b@example.com")
    admin_a_h = _auth_headers(client, "admin-a@example.com")

    resp = client.patch(
        f"/api/v1/auth/users/{admin_b.id}",
        json={"role": "attendee"},
        headers=admin_a_h,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["role"] == "attendee"

    resp = client.patch(
        f"/api/v1/auth/users/{admin_a.id}",
        json={"role": "attendee"},
        headers=admin_a_h,
    )
    assert resp.status_code == 409, resp.text


def test_banner_url_validation(client, db_session, register):
    _make_organizer(db_session)
    org_h = _auth_headers(client, "org@example.com")
    from tests.test_registrations import _create_category

    category = _create_category(db_session)
    now = datetime.now(UTC)
    base = {
        "title": "Banner Test Event",
        "category_id": category.id,
        "start_datetime": (now + timedelta(days=5)).isoformat(),
        "end_datetime": (now + timedelta(days=5, hours=2)).isoformat(),
        "capacity": 10,
        "ticket_price": "0.00",
        "currency": "INR",
        "event_type": "physical",
    }

    resp = client.post(
        "/api/v1/events",
        json={**base, "banner_url": "javascript:alert(1)"},
        headers=org_h,
    )
    assert resp.status_code == 422, resp.text

    resp = client.post(
        "/api/v1/events",
        json={**base, "banner_url": "//evil.example/x.jpg"},
        headers=org_h,
    )
    assert resp.status_code == 422, resp.text

    resp = client.post(
        "/api/v1/events",
        json={**base, "banner_url": "/images/event-music.jpg"},
        headers=org_h,
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["banner_url"] == "/images/event-music.jpg"
    event_id = resp.json()["id"]
    assert client.post(f"/api/v1/events/{event_id}/publish", headers=org_h).is_success
    card = client.get("/api/v1/events").json()["items"][0]
    assert card["banner_url"] == "/images/event-music.jpg"
    assert "online_meeting_url" not in card

    resp = client.post(
        "/api/v1/events",
        json={
            **base,
            "title": "Banner HTTPS Event",
            "banner_url": "https://example.com/x.jpg",
        },
        headers=org_h,
    )
    assert resp.status_code == 201, resp.text


def test_registration_status_filter_keeps_revenue_confirmed_only(
    client, db_session, register
):
    _make_admin(db_session)
    org, event, ids, payer_h = _seed_paid_registrations(db_session, client, register)
    admin_h = _auth_headers(client, "admin@example.com")

    resp = client.get("/api/v1/admin/payments?status=confirmed", headers=admin_h)
    body = resp.json()
    assert body["total"] == 2
    assert Decimal(str(body["revenue_total"])) == Decimal("300.00")

    # Sanity: a cancelled record never counts toward revenue.
    reg = db_session.get(Registration, ids[2])
    reg.status = RegistrationStatus.CANCELLED.value
    db_session.commit()
    resp = client.get("/api/v1/admin/payments?status=cancelled", headers=admin_h)
    assert resp.json()["total"] == 1
    assert Decimal(str(resp.json()["revenue_total"])) == Decimal("0")
