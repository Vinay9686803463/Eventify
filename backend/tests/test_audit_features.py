"""Password reset, reviews, notification triggers, receipt, CSV, expiry."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.models.event import Event
from app.models.notification import Notification
from app.models.registration import Registration
from app.services.auth_service import (
    create_password_reset_token,
    get_user_by_email,
)
from tests.test_registrations import (
    _auth_headers,
    _create_published_event,
    _create_ticket_type,
    _make_organizer,
)


def _paid_setup(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(
        db_session, org.id, capacity=10, is_free=False, base_price="100.00"
    )
    tt = _create_ticket_type(
        db_session, event.id, name="General", price="100.00", quantity=10
    )
    register(email="reviewer@example.com")
    buyer_h = _auth_headers(client, "reviewer@example.com")
    org_h = _auth_headers(client, "org@example.com")
    return org, event, tt, buyer_h, org_h


def _book_and_confirm(client, event, tt, headers, quantity=1):
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": quantity},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    reg = resp.json()
    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "success"},
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_password_reset_single_use_and_enumeration_safe(client, db_session, register):
    register(email="resetme@example.com")
    user = get_user_by_email(db_session, "resetme@example.com")

    token = create_password_reset_token(user)
    resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "BrandNewPass123"},
    )
    assert resp.status_code == 200, resp.text

    # Reusing the same token fails (password hash changed -> fingerprint mismatch).
    resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "AnotherPass123"},
    )
    assert resp.status_code == 400, resp.text

    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "resetme@example.com", "password": "BrandNewPass123"},
        ).status_code
        == 200
    )

    # Forgot-password is generic for unknown and known emails alike.
    for email in ("resetme@example.com", "ghost@example.com"):
        resp = client.post("/api/v1/auth/forgot-password", json={"email": email})
        assert resp.status_code == 200, resp.text
        assert "token" not in resp.text.lower()


def test_reviews_eligibility_duplicates_and_moderation(client, db_session, register):
    org, event, tt, buyer_h, org_h = _paid_setup(client, db_session, register)
    reg = _book_and_confirm(client, event, tt, buyer_h)

    resp = client.post(
        f"/api/v1/events/{event.id}/reviews",
        json={"rating": 5, "comment": "Great event"},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text
    review_id = resp.json()["id"]

    resp = client.post(
        f"/api/v1/events/{event.id}/reviews",
        json={"rating": 4},
        headers=buyer_h,
    )
    assert resp.status_code == 409, resp.text

    # Non-attendees cannot review.
    register(email="outsider@example.com")
    outsider_h = _auth_headers(client, "outsider@example.com")
    resp = client.post(
        f"/api/v1/events/{event.id}/reviews",
        json={"rating": 1},
        headers=outsider_h,
    )
    assert resp.status_code == 403, resp.text

    # Owner can edit; summary reflects the single review.
    resp = client.patch(
        f"/api/v1/events/{event.id}/reviews/{review_id}",
        json={"rating": 4, "comment": "Updated"},
        headers=buyer_h,
    )
    assert resp.status_code == 200 and resp.json()["rating"] == 4

    summary = client.get(f"/api/v1/events/{event.id}/reviews/summary").json()
    assert summary["review_count"] == 1
    assert summary["average_rating"] == 4.0

    # Organizer (non-admin, non-author) cannot delete it; author can.
    resp = client.delete(
        f"/api/v1/events/{event.id}/reviews/{review_id}", headers=org_h
    )
    assert resp.status_code == 403, resp.text
    resp = client.delete(
        f"/api/v1/events/{event.id}/reviews/{review_id}", headers=buyer_h
    )
    assert resp.status_code == 204, resp.text
    assert (
        client.get(f"/api/v1/events/{event.id}/reviews/summary").json()["review_count"]
        == 0
    )
    _ = reg


def test_notification_triggers_on_confirm_cancel_and_event_cancel(
    client, db_session, register
):
    org, event, tt, buyer_h, org_h = _paid_setup(client, db_session, register)
    buyer_id = client.get("/api/v1/auth/me", headers=buyer_h).json()["id"]

    # Free-style confirmation via demo payment boundary: paid -> confirmed notifies.
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=buyer_h,
    )
    reg_id = resp.json()["id"]
    client.post(
        f"/api/v1/registrations/{reg_id}/payment-demo",
        json={"outcome": "success"},
        headers=buyer_h,
    )
    notes = client.get("/api/v1/notifications/me", headers=buyer_h).json()
    assert any(n["type"] == "booking_confirmed" for n in notes)

    # Idempotent re-pay does not duplicate the notification.
    client.post(
        f"/api/v1/registrations/{reg_id}/payment-demo",
        json={"outcome": "success"},
        headers=buyer_h,
    )
    notes = client.get("/api/v1/notifications/me", headers=buyer_h).json()
    assert sum(n["type"] == "booking_confirmed" for n in notes) == 1

    # Cancellation notifies.
    client.post(f"/api/v1/registrations/{reg_id}/cancel", headers=buyer_h)
    notes = client.get("/api/v1/notifications/me", headers=buyer_h).json()
    assert any(n["type"] == "booking_cancelled" for n in notes)

    # Event cancellation notifies booked attendees (use a second event
    # because the cancelled registration still occupies the unique slot).
    event2 = _create_published_event(
        db_session,
        org.id,
        capacity=10,
        is_free=True,
        base_price="0.00",
        category_id=event.category_id,
    )
    tt2 = _create_ticket_type(
        db_session, event2.id, name="Free", price="0.00", quantity=10
    )
    register(email="second@example.com")
    second_h = _auth_headers(client, "second@example.com")
    resp = client.post(
        f"/api/v1/events/{event2.id}/register",
        json={"ticket_type_id": tt2.id, "quantity": 1},
        headers=second_h,
    )
    assert resp.status_code == 201, resp.text

    resp = client.post(f"/api/v1/events/{event2.id}/cancel", headers=org_h)
    assert resp.status_code == 200, resp.text
    notes = client.get("/api/v1/notifications/me", headers=second_h).json()
    assert any(n["type"] == "event_cancelled" for n in notes)
    _ = buyer_id


def test_receipt_and_csv_export_authorization(client, db_session, register):
    org, event, tt, buyer_h, org_h = _paid_setup(client, db_session, register)
    reg = _book_and_confirm(client, event, tt, buyer_h)

    resp = client.get(f"/api/v1/registrations/{reg['id']}/receipt", headers=buyer_h)
    assert resp.status_code == 200, resp.text
    assert "DEMO BOOKING RECEIPT" in resp.text
    assert reg["registration_number"] in resp.text

    register(email="nosy@example.com")
    nosy_h = _auth_headers(client, "nosy@example.com")
    resp = client.get(f"/api/v1/registrations/{reg['id']}/receipt", headers=nosy_h)
    assert resp.status_code == 403, resp.text

    resp = client.get(
        f"/api/v1/organizer/events/{event.id}/registrations/export", headers=org_h
    )
    assert resp.status_code == 200, resp.text
    assert "registration_number" in resp.text
    assert reg["registration_number"] in resp.text

    resp = client.get(
        f"/api/v1/organizer/events/{event.id}/registrations/export", headers=nosy_h
    )
    assert resp.status_code == 403, resp.text


def test_expired_pending_reservation_releases_seats(client, db_session, register):
    org, event, tt, buyer_h, org_h = _paid_setup(client, db_session, register)
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 4},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text
    reg_id = resp.json()["id"]
    db_session.expire_all()
    assert db_session.get(Event, event.id).available_seats == 6

    # Force expiry, then hit availability (which sweeps expired pendings).
    reg = db_session.get(Registration, reg_id)
    reg.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db_session.commit()

    resp = client.get(f"/api/v1/events/{event.id}/availability")
    assert resp.status_code == 200, resp.text
    assert resp.json()["available_seats"] == 10

    db_session.expire_all()
    assert db_session.get(Registration, reg_id).status == "expired"
    _ = Decimal
    _ = Notification
    _ = select


def test_refresh_token_invalidated_after_password_change(client, db_session, register):
    register(email="refreshme@example.com")
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "refreshme@example.com", "password": "StrongPassword123"},
    )
    assert login.status_code == 200, login.text
    refresh_token = login.json()["refresh_token"]
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert resp.status_code == 200, resp.text

    resp = client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "StrongPassword123",
            "new_password": "ChangedPass123",
        },
        headers=headers,
    )
    assert resp.status_code == 200, resp.text

    # The pre-change refresh token no longer works.
    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert resp.status_code == 401, resp.text


def test_expired_password_reset_token_rejected(client, db_session, register):
    register(email="expired@example.com")
    user = get_user_by_email(db_session, "expired@example.com")
    token = create_password_reset_token(user, expires_minutes=-1)
    resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "WhateverPass123"},
    )
    assert resp.status_code == 400, resp.text


def test_reregister_after_failed_payment_and_cancel(client, db_session, register):
    org, event, tt, buyer_h, org_h = _paid_setup(client, db_session, register)

    reg = _book_and_confirm_pending(client, event, tt, buyer_h)
    # Fail the payment -> cancelled, seats released.
    resp = client.post(
        f"/api/v1/registrations/{reg['id']}/payment-demo",
        json={"outcome": "failed"},
        headers=buyer_h,
    )
    assert resp.status_code == 200 and resp.json()["status"] == "cancelled"

    # Re-registering the same event must succeed (not 500 on the unique
    # user+event constraint) and issue a single live ticket set on confirm.
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text
    reg2 = resp.json()
    assert reg2["id"] == reg["id"]  # row reactivated, no duplicate

    resp = client.post(
        f"/api/v1/registrations/{reg2['id']}/payment-demo",
        json={"outcome": "success"},
        headers=buyer_h,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "confirmed"
    assert len(resp.json()["tickets"]) == 1

    # Cancel then register a third time (free path through same event is
    # paid here, so confirm again after cancel).
    client.post(f"/api/v1/registrations/{reg2['id']}/cancel", headers=buyer_h)
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text


def _book_and_confirm_pending(client, event, tt, headers):
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()
