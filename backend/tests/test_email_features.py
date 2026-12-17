"""Email delivery (mocked SMTP), verification flow, graceful no-provider."""

import re

import pytest
from sqlalchemy import event as orm_event

from app.core.config import settings
from app.core.security import decode_token
from app.models.venue import Venue
from app.services import email_service
from app.services.auth_service import (
    create_email_verification_token,
    create_password_reset_token,
    get_user_by_email,
)
from tests.test_registrations import (
    _auth_headers,
    _create_published_event,
    _create_ticket_type,
    _make_admin,
    _make_organizer,
)


def _expect_count(captured, count):
    assert email_service.wait_for_pending_emails()
    assert len(captured) == count


@pytest.fixture()
def captured(client, monkeypatch):
    # The application lifespan owns the queue. Finish every send while the
    # transport is still mocked, including on a failed assertion.
    assert email_service.wait_for_pending_emails()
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
        assert email_service.wait_for_pending_emails()


def _parts(message):
    assert message.get_content_type() == "multipart/alternative"
    assert not message.get("Cc") and not message.get("Bcc")
    assert len(message["To"].addresses) == 1
    assert message["From"].addresses[0].display_name == "Eventify"
    return [message.get_body((kind,)).get_content() for kind in ("plain", "html")]


def _token(message, path):
    plain, html = _parts(message)
    url = f"http://localhost:5173/{path}#token="
    match = re.search(re.escape(url) + r"([\w.-]+)", plain)
    assert match and f'href="{match[0]}"' in html
    return match[1]


@pytest.mark.parametrize("typed", [False, True])
def test_waitlist_email_and_inventory(client, db_session, register, captured, typed):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=1, is_free=True)
    payload = {}
    if typed:
        tt = _create_ticket_type(db_session, event.id, price="0.00", quantity=1)
        payload["ticket_type_id"] = tt.id
    for address in ("holder@example.com", "next@example.com"):
        register(email=address)
    holder = _auth_headers(client, "holder@example.com")
    next_user = _auth_headers(client, "next@example.com")
    path = f"/api/v1/events/{event.id}"
    reg = client.post(path + "/register", json=payload, headers=holder).json()
    if typed:
        assert client.get(path + "/ticket-types").json()[0]["remaining"] == 0
    assert client.post(path + "/waitlist", headers=next_user).status_code == 201
    assert client.get(path + "/availability", headers=next_user).json()["on_waitlist"]
    assert not client.get(path + "/availability").json()["on_waitlist"]
    queue = f"/api/v1/organizer/events/{event.id}/waitlist"
    assert client.get(queue, headers=next_user).status_code == 403
    assert (
        client.get(queue, headers=_auth_headers(client, org.email)).json()[0]["status"]
        == "waiting"
    )
    cancel = f"/api/v1/registrations/{reg['id']}/cancel"
    for _ in range(2):
        assert client.post(cancel, headers=holder).status_code == 200
    assert email_service.wait_for_pending_emails()
    (message,) = [m for m in captured if "Waitlist update" in str(m["Subject"])]
    assert str(message["To"]) == "next@example.com"
    for body in _parts(message):
        assert event.title in body
        assert (f"/event/{event.id}" if typed else "/attendee?section=bookings") in body
    if typed:
        assert client.get(path + "/ticket-types").json()[0]["remaining"] == 1
        assert client.post(
            path + "/register", headers=next_user, json=payload
        ).is_success
    assert not client.get(path + "/availability", headers=next_user).json()[
        "on_waitlist"
    ]
    assert len(client.get("/api/v1/tickets/me", headers=next_user).json()) == 1


def test_password_reset_email_sent_with_generic_endpoint_response(
    client, db_session, register, login, captured
):
    email = "resetbuyer@example.com"
    register(email=email)
    refresh = login(email=email).json()["refresh_token"]
    _expect_count(captured, 2)
    captured.clear()
    user = get_user_by_email(db_session, email)
    other_token = create_password_reset_token(user)

    resp = client.post("/api/v1/auth/forgot-password", json={"email": email.upper()})
    assert resp.status_code == 200, resp.text
    unknown = client.post(
        "/api/v1/auth/forgot-password", json={"email": "missing@example.com"}
    )
    assert unknown.status_code == 200 and unknown.json() == resp.json()
    assert "token" not in resp.text and email not in resp.text
    _expect_count(captured, 1)
    message = captured[0]
    assert message["Subject"] == "Reset your Eventify password"
    assert message["To"] == email
    assert all("15 minutes" in part for part in _parts(message))
    token = _token(message, "reset-password")
    claims = decode_token(token, expected_type="password_reset")
    assert claims["exp"] - claims["iat"] == 900

    for password in ("short", "x" * 129):
        bad = client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": password},
        )
        assert bad.status_code == 422 and token not in bad.text

    resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "ResetDonePass123"},
    )
    assert resp.status_code == 200, resp.text
    for used in (token, other_token):
        resp = client.post(
            "/api/v1/auth/reset-password",
            json={"token": used, "new_password": "SecondTryPass123"},
        )
        assert resp.status_code == 400, resp.text
    assert login(email=email).status_code == 401
    assert login(email=email, password="ResetDonePass123").status_code == 200
    assert (
        client.post("/api/v1/auth/refresh", json={"refresh_token": refresh}).status_code
        == 401
    )


def test_no_provider_is_graceful_noop(client, db_session, register, monkeypatch):
    monkeypatch.setattr(settings, "email_provider", "none")
    register(email="quiet@example.com")
    resp = client.post(
        "/api/v1/auth/forgot-password", json={"email": "quiet@example.com"}
    )
    assert resp.status_code == 200, resp.text
    assert "token" not in resp.text.lower()
    headers = _auth_headers(client, "quiet@example.com")
    assert (
        client.post("/api/v1/auth/verify-email/request", headers=headers).status_code
        == 503
    )


def test_disabled_account_cannot_recover_or_verify(
    client, db_session, register, captured
):
    email = "inactive@example.com"
    register(email=email)
    user = get_user_by_email(db_session, email)
    reset = create_password_reset_token(user)
    verify = create_email_verification_token(user)
    user.is_active = False
    db_session.commit()
    before = user.password_hash
    forgot = "/api/v1/auth/forgot-password"
    assert (
        client.post(forgot, json={"email": email}).json()
        == client.post(forgot, json={"email": "absent@example.com"}).json()
    )
    assert (
        client.post(
            "/api/v1/auth/reset-password",
            json={"token": reset, "new_password": "InactivePass123"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/auth/verify-email/confirm", json={"token": verify}
        ).status_code
        == 400
    )
    _expect_count(captured, 2)
    assert user.password_hash == before and not user.email_verified


def test_email_verification_optional_no_lockout(client, db_session, register, captured):
    resp = register(email="verifyme@example.com")
    assert resp.status_code == 201, resp.text
    assert resp.json()["email_verified"] is False

    # Registration triggered a verification email (captured, not delivered for real).
    _expect_count(captured, 2)

    # Unverified users can still log in (no lockout).
    headers = _auth_headers(client, "verifyme@example.com")

    user = get_user_by_email(db_session, "verifyme@example.com")
    assert user.email_verified_at is None
    resend = "/api/v1/auth/verify-email/request"
    assert client.post(resend).status_code == 401
    assert client.post(resend, headers=headers).status_code == 200
    _expect_count(captured, 3)
    token = _token(captured[-1], "verify-email")
    assert all("24 hours" in part for part in _parts(captured[-1]))
    claims = decode_token(token, expected_type="email_verify")
    assert claims["exp"] - claims["iat"] == 86400
    for invalid in (
        create_email_verification_token(user, expires_hours=-1),
        create_password_reset_token(user),
        headers["Authorization"].split()[1],
    ):
        assert (
            client.post(
                "/api/v1/auth/verify-email/confirm", json={"token": invalid}
            ).status_code
            == 400
        )
    assert (
        client.post(
            "/api/v1/auth/reset-password",
            json={"token": token, "new_password": "WrongPurpose123"},
        ).status_code
        == 400
    )
    assert user.email_verified_at is None
    resp = client.post("/api/v1/auth/verify-email/confirm", json={"token": token})
    assert resp.status_code == 200, resp.text
    assert resp.json()["email_verified"] is True
    verified_at = user.email_verified_at
    assert verified_at is not None

    # Confirming again is idempotent.
    resp = client.post("/api/v1/auth/verify-email/confirm", json={"token": token})
    assert resp.status_code == 200, resp.text

    resp = client.post(
        "/api/v1/auth/verify-email/confirm", json={"token": "invalid.invalid.invalid"}
    )
    assert resp.status_code == 400, resp.text
    assert client.post(resend, headers=headers).status_code == 200
    _expect_count(captured, 3)
    assert user.email_verified_at == verified_at
    assert client.get("/api/v1/auth/me", headers=headers).json()["email_verified"]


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
    _expect_count(captured, 2)
    captured.clear()  # drop registration verification email
    buyer_h = _auth_headers(client, "bookbuyer@example.com")

    resp = client.post(
        f"/api/v1/events/{event.id}/register",
        json={"ticket_type_id": tt.id, "quantity": 1},
        headers=buyer_h,
    )
    assert resp.status_code == 201, resp.text
    reg_id = resp.json()["id"]
    _expect_count(captured, 0)  # pending: no confirmation email yet

    resp = client.post(
        f"/api/v1/registrations/{reg_id}/payment-demo",
        json={"outcome": "success"},
        headers=buyer_h,
    )
    assert resp.status_code == 200, resp.text
    _expect_count(captured, 1)
    assert "Booking confirmed" in captured[0]["Subject"]
    for part in _parts(captured[0]):
        assert resp.json()["registration_number"] in part
        assert "INR 100.00" in part and "demo payment" in part
        assert "no real charge" in part and "section=tickets" in part
        assert "IST" in part and "Tickets: 1" in part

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

    _expect_count(captured, 2)
    subjects = [m["Subject"] for m in captured]
    assert "Welcome to Eventify" in subjects
    assert "Verify your Eventify email" in subjects

    welcome = next(m for m in captured if m["Subject"] == "Welcome to Eventify")
    for part in _parts(welcome):
        assert "Explore events" in part and "token=" not in part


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

    _expect_count(captured, 3)
    captured.clear()  # drop booking/verification emails
    org_h = _auth_headers(client, "cancel.org@example.com")
    resp = client.post(f"/api/v1/events/{event.id}/cancel", headers=org_h)
    assert resp.status_code == 200, resp.text

    _expect_count(captured, 1)
    subjects = [m["Subject"] for m in captured]
    assert any(s.startswith("Event cancelled") for s in subjects), subjects
    for part in _parts(captured[0]):
        assert "cancel" in part.lower() and "token=" not in part
        assert "seats" not in part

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


@pytest.mark.parametrize("action", ["cancel", "delete", "status"])
def test_only_active_bookings_get_individual_cancellation_emails(
    action, client, db_session, register, captured
):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id)
    event.title = "Music <script>alert(1)</script> & More\r\nBcc: fake"
    event.venue = Venue(
        name="Hall & Garden",
        address="2 Main St",
        city="Pune",
        country="IN",
        capacity=12,
    )
    db_session.commit()
    admin = _make_admin(db_session)
    manager = _auth_headers(client, admin.email if action == "status" else org.email)
    event_url = f"/api/v1/events/{event.id}"
    buyers = ["one@example.com", "two@example.com", "three@example.com"]
    for email in buyers:
        register(email=email, full_name="<b>Test</b>")
        headers = _auth_headers(client, email)
        resp = client.post(
            f"{event_url}/register", json={"quantity": 2}, headers=headers
        )
        assert resp.status_code == 201
    _expect_count(captured, 9)
    mail = captured[-1]
    assert "Booking confirmed" in mail["Subject"] and "\n" not in mail["Subject"]
    plain, html = _parts(mail)
    assert "Total: Free" in plain and "Hall & Garden, 2 Main St, Pune" in plain
    assert "Hall &amp; Garden" in html and "&lt;b&gt;Test" in html
    assert "<script>" not in html and "&lt;script&gt;" in html
    assert "Tickets: 2" in plain and "IST" in plain
    captured.clear()
    cancel_url = f"/api/v1/registrations/{resp.json()['id']}/cancel"
    for _ in range(2):
        assert client.post(cancel_url, headers=headers).status_code == 200
    _expect_count(captured, 1)
    assert "Booking cancelled" in captured[0]["Subject"]
    assert captured[0]["To"] == buyers[-1]
    for part in _parts(captured[0]):
        assert "section=bookings" in part and "no longer valid" in part
        assert resp.json()["registration_number"] in part

    captured.clear()
    if action == "delete":
        assert client.delete(event_url, headers=manager).status_code == 204
    elif action == "status":
        for _ in range(2):
            assert (
                client.patch(
                    f"{event_url}/status", json={"status": "cancelled"}, headers=manager
                ).status_code
                == 200
            )
    else:
        for status in (200, 409):
            assert (
                client.post(f"{event_url}/cancel", headers=manager).status_code
                == status
            )
    _expect_count(captured, 2)
    assert sorted(str(m["To"]) for m in captured) == buyers[:2]
    for mail in captured:
        assert "Event cancelled" in mail["Subject"]
        for part in _parts(mail):
            assert "IST" in part and "Pune" in part and "section=bookings" in part
            assert not any(email in part for email in buyers)


def test_failed_commit_cannot_queue_booking(db_session, register, captured):
    from app.schemas.registration import RegistrationCreate
    from app.services.registration_service import register_for_event

    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id)
    register()
    user = get_user_by_email(db_session, "customer@example.com")
    _expect_count(captured, 2)
    captured.clear()

    @orm_event.listens_for(db_session, "before_commit", once=True)
    def reject_commit(session):
        raise RuntimeError("commit failed")

    with pytest.raises(RuntimeError, match="commit failed"):
        register_for_event(
            db_session,
            event_id=event.id,
            user=user,
            data=RegistrationCreate(quantity=1),
        )
    db_session.rollback()
    _expect_count(captured, 0)


def test_logout_requires_auth(client, register):
    register(email="logoutuser@example.com")
    headers = _auth_headers(client, "logoutuser@example.com")
    resp = client.post("/api/v1/auth/logout", headers=headers)
    assert resp.status_code == 200, resp.text
    resp = client.post("/api/v1/auth/logout")
    assert resp.status_code == 401, resp.text
