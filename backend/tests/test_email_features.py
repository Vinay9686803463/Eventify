"""Email delivery (mocked SMTP), verification flow, graceful no-provider."""

import pytest

from app.core.config import settings
from app.services import email_service
from app.services.auth_service import (
    create_email_verification_token,
    get_user_by_email,
)
from tests.test_registrations import (
    _auth_headers,
    _create_published_event,
    _create_ticket_type,
    _make_organizer,
)


def _wait_captured(captured, count=1, timeout=3.0):
    import time

    deadline = time.time() + timeout
    while time.time() < deadline:
        if len(captured) >= count:
            return True
        time.sleep(0.05)
    return len(captured) >= count


@pytest.fixture()
def captured(monkeypatch):
    # Drain stale queued messages from prior tests (global bounded queue).
    email_service.wait_for_pending_emails()
    sent: list = []

    def fake_send(message):
        sent.append(message)

    monkeypatch.setattr(email_service, "_send_smtp", fake_send)
    monkeypatch.setattr(settings, "email_provider", "smtp")
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.test")
    monkeypatch.setattr(settings, "smtp_from_email", "no-reply@example.com")
    try:
        yield sent
    finally:
        email_service.wait_for_pending_emails()


def _body_text(message) -> str:
    parts = []
    if message.is_multipart():
        for part in message.walk():
            if part.get_content_type() in ("text/plain", "text/html"):
                parts.append(part.get_payload(decode=True).decode())
    else:
        parts.append(message.get_payload(decode=True).decode())
    return "\n".join(parts)


def test_password_reset_email_sent_with_generic_endpoint_response(
    client, db_session, register, captured
):
    register(email="resetbuyer@example.com")
    captured.clear()  # drop the registration verification email
    user = get_user_by_email(db_session, "resetbuyer@example.com")

    resp = client.post(
        "/api/v1/auth/forgot-password", json={"email": "resetbuyer@example.com"}
    )
    assert resp.status_code == 200, resp.text
    assert _wait_captured(captured, 1)
    message = captured[0]
    assert message["Subject"] == "Reset your Eventify password"
    body = _body_text(message)
    assert "/reset-password?token=" in body
    assert "Event" in body and "ify" in body  # branded header

    # The delivered token actually resets the password (single-use).
    import re

    token = re.search(r"token=([A-Za-z0-9_\-\.]+)", body).group(1)
    resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "ResetDonePass123"},
    )
    assert resp.status_code == 200, resp.text
    _ = user
    resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "SecondTryPass123"},
    )
    assert resp.status_code == 400, resp.text


def test_no_provider_is_graceful_noop(client, db_session, register, monkeypatch):
    monkeypatch.setattr(settings, "email_provider", "none")
    register(email="quiet@example.com")
    resp = client.post(
        "/api/v1/auth/forgot-password", json={"email": "quiet@example.com"}
    )
    assert resp.status_code == 200, resp.text
    assert "token" not in resp.text.lower()


def test_email_verification_optional_no_lockout(client, db_session, register, captured):
    resp = register(email="verifyme@example.com")
    assert resp.status_code == 201, resp.text
    assert resp.json()["email_verified"] is False

    # Registration triggered a verification email (captured, not delivered for real).
    assert _wait_captured(captured, 2)

    # Unverified users can still log in (no lockout).
    headers = _auth_headers(client, "verifyme@example.com")

    user = get_user_by_email(db_session, "verifyme@example.com")
    token = create_email_verification_token(user)
    resp = client.post("/api/v1/auth/verify-email/confirm", json={"token": token})
    assert resp.status_code == 200, resp.text
    assert resp.json()["email_verified"] is True

    # Confirming again is idempotent.
    resp = client.post("/api/v1/auth/verify-email/confirm", json={"token": token})
    assert resp.status_code == 200, resp.text

    resp = client.post(
        "/api/v1/auth/verify-email/confirm", json={"token": "invalid.invalid.invalid"}
    )
    assert resp.status_code == 400, resp.text
    _ = headers


def test_booking_emails_sent_and_failure_is_best_effort(
    client, db_session, register, captured, monkeypatch
):
    org = _make_organizer(db_session)
    event = _create_published_event(
        db_session, org.id, capacity=10, is_free=False, base_price="100.00"
    )
    tt = _create_ticket_type(
        db_session, event.id, name="General", price="100.00", quantity=10
    )
    register(email="bookbuyer@example.com")
    captured.clear()  # drop registration verification email
    buyer_h = _auth_headers(client, "bookbuyer@example.com")

    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text
    reg_id = resp.json()["id"]
    assert captured == []  # pending: no confirmation email yet

    resp = client.post(
        f"/api/v1/registrations/{reg_id}/payment-demo",
        json={"outcome": "success"},
        headers=buyer_h,
    )
    assert resp.status_code == 200, resp.text
    assert _wait_captured(captured, 1)
    assert "Booking confirmed" in captured[0]["Subject"]
    assert reg_id is not None

    # SMTP failure must not break cancellation.
    def boom(_message):
        raise RuntimeError("smtp down")

    monkeypatch.setattr(email_service, "_send_smtp", boom)
    resp = client.post(f"/api/v1/registrations/{reg_id}/cancel", headers=buyer_h)
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "cancelled"


def test_welcome_email_sent_at_registration_without_tokens(client, captured):
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Welcome User",
            "email": "welcome.user@example.com",
            "password": "StrongPassword123",
        },
    )
    assert resp.status_code == 201, resp.text

    subjects = [m["Subject"] for m in captured]
    assert "Welcome to Eventify" in subjects
    assert "Verify your Eventify email" in subjects

    welcome = next(m for m in captured if m["Subject"] == "Welcome to Eventify")
    body = _body_text(welcome)
    assert "Explore events" in body  # branded CTA
    # The welcome email must never carry a token link.
    assert "token=" not in body


def test_event_cancellation_email_best_effort(
    client, db_session, register, captured, monkeypatch
):
    org = _make_organizer(db_session, email="cancel.org@example.com")
    event = _create_published_event(db_session, org.id, capacity=10, is_free=True)
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=10
    )
    register(email="cancelticket@example.com")
    buyer_h = _auth_headers(client, "cancelticket@example.com")

    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text

    captured.clear()  # drop booking/verification emails
    org_h = _auth_headers(client, "cancel.org@example.com")
    resp = client.post(f"/api/v1/events/{event.id}/cancel", headers=org_h)
    assert resp.status_code == 200, resp.text

    subjects = [m["Subject"] for m in captured]
    assert any(s.startswith("Event cancelled") for s in subjects), subjects
    body = _body_text(captured[0])
    assert "cancel" in body.lower()
    assert "token=" not in body

    # SMTP failure must not break event cancellation either.
    def boom(_message):
        raise RuntimeError("smtp down")

    monkeypatch.setattr(email_service, "_send_smtp", boom)
    event2 = _create_published_event(
        db_session, org.id, capacity=5, is_free=True, category_id=event.category_id
    )
    tt2 = _create_ticket_type(
        db_session, event2.id, name="Free", price="0.00", quantity=5
    )
    resp = client.post(
        f"/api/v1/events/{event2.id}/register",
        json={"ticket_type_id": tt2.id, "quantity": 1},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text
    resp = client.post(f"/api/v1/events/{event2.id}/cancel", headers=org_h)
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "cancelled"


def test_welcome_and_event_cancelled_emails(client, db_session, register, captured):
    register(email="welcomer@example.com")
    subjects = [str(m["Subject"]) for m in captured]
    assert any("Welcome to Eventify" in s for s in subjects)
    assert any("Verify your Eventify email" in s for s in subjects)

    org = _make_organizer(db_session)
    event = _create_published_event(
        db_session, org.id, capacity=10, is_free=True, base_price="0.00"
    )
    tt = _create_ticket_type(
        db_session, event.id, name="Free", price="0.00", quantity=10
    )
    org_h = _auth_headers(client, "org@example.com")
    buyer_h = _auth_headers(client, "welcomer@example.com")
    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text

    captured.clear()
    resp = client.post(f"/api/v1/events/{event.id}/cancel", headers=org_h)
    assert resp.status_code == 200, resp.text
    assert any("Event cancelled" in str(m["Subject"]) for m in captured)


def test_logout_requires_auth(client, register):
    register(email="logoutuser@example.com")
    headers = _auth_headers(client, "logoutuser@example.com")
    resp = client.post("/api/v1/auth/logout", headers=headers)
    assert resp.status_code == 200, resp.text
    resp = client.post("/api/v1/auth/logout")
    assert resp.status_code == 401, resp.text
