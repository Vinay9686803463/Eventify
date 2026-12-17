from datetime import UTC, datetime, timedelta

import pytest

from app.core.security import hash_password
from app.models.category import Category
from app.models.user import User, UserRole


def _mk_user(db_session, email, role):
    u = User(
        full_name=role,
        email=email,
        password_hash=hash_password("StrongPassword123"),
        role=role,
        is_active=True,
    )
    db_session.add(u)
    db_session.commit()
    db_session.refresh(u)
    return u


def _login(client, email):
    r = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123"},
    )
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _seed_event(client, db_session, organizer_headers, *, starts_in=timedelta(hours=1)):
    now = datetime.now(UTC)
    cat = Category(
        name=f"Cat-{now.timestamp()}",
        slug=f"cat-{now.timestamp()}",
        is_active=True,
    )
    db_session.add(cat)
    db_session.commit()
    db_session.refresh(cat)

    start = now + starts_in
    end = start + timedelta(hours=2)
    payload = {
        "title": "Event",
        "description": "d",
        "short_description": "s",
        "event_type": "physical",
        "start_datetime": start.isoformat(),
        "end_datetime": end.isoformat(),
        "registration_start": (now - timedelta(hours=2)).isoformat(),
        "registration_end": start.isoformat(),
        "capacity": 10,
        "ticket_price": "0.00",
        "currency": "INR",
        "category_id": cat.id,
    }
    r = client.post("/api/v1/events", json=payload, headers=organizer_headers)
    assert r.status_code == 201, r.text
    event = r.json()
    pub = client.post(
        f"/api/v1/events/{event['id']}/publish", headers=organizer_headers
    )
    assert pub.status_code == 200, pub.text
    tt = client.post(
        f"/api/v1/events/{event['id']}/ticket-types",
        json={"name": "General", "price": "0.00", "quantity": 10},
        headers=organizer_headers,
    )
    assert tt.status_code == 201, tt.text
    return event, tt.json()


def test_qr_verify_and_checkin_flow(client, db_session):
    _mk_user(db_session, "org@example.com", UserRole.ORGANIZER.value)
    _mk_user(db_session, "att@example.com", UserRole.ATTENDEE.value)
    _mk_user(db_session, "other@example.com", UserRole.ATTENDEE.value)
    org_h = _login(client, "org@example.com")
    att_h = _login(client, "att@example.com")
    other_h = _login(client, "other@example.com")

    event, tt = _seed_event(client, db_session, org_h)

    reg = client.post(
        f"/api/v1/events/{event['id']}/register",
        json={"ticket_type_id": tt["id"], "quantity": 1},
        headers=att_h,
    )
    assert reg.status_code == 201, reg.text
    ticket_id = reg.json()["tickets"][0]["id"]

    qr = client.get(f"/api/v1/tickets/{ticket_id}/qr", headers=att_h)
    assert qr.status_code == 200, qr.text
    token = qr.json()["qr_token"]

    denied = client.get(f"/api/v1/tickets/{ticket_id}/qr", headers=other_h)
    assert denied.status_code == 403
    ticket_list = f"/api/v1/organizer/events/{event['id']}/tickets"
    assert client.get(ticket_list, headers=att_h).status_code == 403
    assert [t["id"] for t in client.get(ticket_list, headers=org_h).json()] == [
        ticket_id
    ]
    download = f"/api/v1/tickets/{ticket_id}/download"
    for headers in (org_h, other_h):
        assert client.get(download, headers=headers).status_code == 403
    for fmt, signature in [("png", b"\x89PNG\r\n\x1a\n"), ("svg", b"<svg")]:
        image = client.get(download, params={"format": fmt}, headers=att_h)
        assert image.status_code == 200
        assert signature in image.content
        assert image.headers["Cache-Control"] == "no-store"
        assert image.headers["Content-Disposition"].endswith(f'.{fmt}"')
    assert client.get(download + "?format=html", headers=att_h).status_code == 422

    verify = client.post(
        f"/api/v1/events/{event['id']}/tickets/verify",
        json={"qr_token": token},
        headers=org_h,
    )
    assert verify.status_code == 200, verify.text
    body = verify.json()
    assert body["valid"] is True
    assert body["already_checked_in"] is False

    checkin = client.post(
        f"/api/v1/events/{event['id']}/check-in",
        json={"qr_token": token},
        headers=org_h,
    )
    assert checkin.status_code == 200, checkin.text
    assert client.get(download, headers=att_h).status_code == 409

    dup = client.post(
        f"/api/v1/events/{event['id']}/check-in",
        json={"qr_token": token},
        headers=org_h,
    )
    assert dup.status_code == 409
    assert dup.json()["code"] == "already_checked_in"

    verify2 = client.post(
        f"/api/v1/events/{event['id']}/tickets/verify",
        json={"qr_token": token},
        headers=org_h,
    )
    assert verify2.status_code == 200
    assert verify2.json()["already_checked_in"] is True
    assert verify2.json()["valid"] is False


def test_tampered_and_wrong_event_qr_rejected(client, db_session):
    _mk_user(db_session, "org2@example.com", UserRole.ORGANIZER.value)
    _mk_user(db_session, "att2@example.com", UserRole.ATTENDEE.value)
    org_h = _login(client, "org2@example.com")
    att_h = _login(client, "att2@example.com")

    event, tt = _seed_event(client, db_session, org_h)
    event2, _tt2 = _seed_event(client, db_session, org_h)

    reg = client.post(
        f"/api/v1/events/{event['id']}/register",
        json={"ticket_type_id": tt["id"], "quantity": 1},
        headers=att_h,
    )
    assert reg.status_code == 201, reg.text
    token = client.get(
        f"/api/v1/tickets/{reg.json()['tickets'][0]['id']}/qr", headers=att_h
    ).json()["qr_token"]

    tampered = token[:-1] + ("A" if token[-1] != "A" else "B")
    bad = client.post(
        f"/api/v1/events/{event['id']}/tickets/verify",
        json={"qr_token": tampered},
        headers=org_h,
    )
    assert bad.status_code == 400

    # HMAC-SHA256 has two unused bits in the final base64url character.
    # Changing only those bits must not create another accepted token.
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    alias = token[:-1] + alphabet[alphabet.index(token[-1]) ^ 1]
    noncanonical = client.post(
        f"/api/v1/events/{event['id']}/check-in",
        json={"qr_token": alias},
        headers=org_h,
    )
    assert noncanonical.status_code == 400

    wrong_event = client.post(
        f"/api/v1/events/{event2['id']}/tickets/verify",
        json={"qr_token": token},
        headers=org_h,
    )
    assert wrong_event.status_code == 409
    assert wrong_event.json()["code"] != "already_checked_in"


@pytest.mark.parametrize("cancelled", [True, False], ids=["cancelled", "too-early"])
def test_closed_event_rejects_qr_and_manual_checkin(client, db_session, cancelled):
    _mk_user(db_session, "host@example.com", UserRole.ORGANIZER.value)
    _mk_user(db_session, "guest@example.com", UserRole.ATTENDEE.value)
    org = _login(client, "host@example.com")
    guest = _login(client, "guest@example.com")
    event, tt = _seed_event(
        client, db_session, org, starts_in=timedelta(hours=1 if cancelled else 48)
    )
    path = f"/api/v1/events/{event['id']}"
    booking = client.post(
        f"{path}/register", json={"ticket_type_id": tt["id"]}, headers=guest
    )
    assert booking.status_code == 201
    ticket_id = booking.json()["tickets"][0]["id"]
    token = client.get(f"/api/v1/tickets/{ticket_id}/qr", headers=guest).json()[
        "qr_token"
    ]
    if cancelled:
        assert client.post(f"{path}/cancel", headers=org).status_code == 200
        download = client.get(f"/api/v1/tickets/{ticket_id}/download", headers=guest)
        assert download.status_code == 409
        verify = client.post(
            f"{path}/tickets/verify", json={"qr_token": token}, headers=org
        )
        assert verify.status_code == 409
        tickets = client.get("/api/v1/tickets/me", headers=guest).json()
        detail = client.get(
            f"/api/v1/registrations/{booking.json()['id']}", headers=guest
        ).json()
        assert tickets[0]["event_status"] == detail["event_status"] == "cancelled"
    for suffix, payload in [
        ("", {"qr_token": token}),
        ("/manual", {"ticket_id": ticket_id}),
    ]:
        result = client.post(f"{path}/check-in{suffix}", headers=org, json=payload)
        assert result.status_code == 409
        assert result.json()["code"] != "already_checked_in"
        reason = "Event is cancelled" if cancelled else "not within the check-in window"
        assert reason in result.json()["detail"]
    assert client.get(f"{path}/attendance", headers=org).json() == []


def test_late_admission_void_and_superseded_ticket_rejected(
    client, db_session, monkeypatch
):
    from app.services import attendance_service

    _mk_user(db_session, "door@example.com", "organizer")
    _mk_user(db_session, "visitor@example.com", "attendee")
    host = _login(client, "door@example.com")
    attendee = _login(client, "visitor@example.com")
    event, tier = _seed_event(client, db_session, host)
    path = f"/api/v1/events/{event['id']}"

    def book():
        payload = {"ticket_type_id": tier["id"]}
        result = client.post(path + "/register", json=payload, headers=attendee)
        assert result.status_code == 201
        return result.json()

    booking = book()
    ticket_id = booking["tickets"][0]["id"]
    qr = f"/api/v1/tickets/{ticket_id}/qr"
    token = client.get(qr, headers=attendee).json()["qr_token"]
    checkins = [
        ("/check-in", {"qr_token": token}),
        ("/check-in/manual", {"ticket_id": ticket_id}),
    ]
    with monkeypatch.context() as clock:
        late = datetime.now(UTC) + timedelta(days=1)
        clock.setattr(attendance_service, "_utcnow", lambda: late)
        for route, data in checkins:
            denied = client.post(path + route, json=data, headers=host)
            assert denied.status_code == 409 and "window" in denied.json()["detail"]
    cancel = f"/api/v1/registrations/{booking['id']}/cancel"
    assert client.post(cancel, headers=attendee).status_code == 200
    assert client.get(qr, headers=attendee).status_code == 409
    for route, data in checkins:
        assert client.post(path + route, json=data, headers=host).status_code == 409
    assert book()["registration_number"] != booking["registration_number"]
    rejected = client.post(path + "/check-in", json={"qr_token": token}, headers=host)
    assert rejected.status_code in (404, 409)
    assert not client.get(path + "/attendance", headers=host).json()


def test_other_organizer_cannot_verify_or_admit_ticket(client, db_session):
    for name, role in (
        ("host", "organizer"),
        ("other", "organizer"),
        ("guest", "attendee"),
    ):
        _mk_user(db_session, f"{name}@example.com", role)
    owner = _login(client, "host@example.com")
    other = _login(client, "other@example.com")
    guest = _login(client, "guest@example.com")
    event, tt = _seed_event(client, db_session, owner)
    path = f"/api/v1/events/{event['id']}"
    reg = client.post(
        f"{path}/register", json={"ticket_type_id": tt["id"]}, headers=guest
    ).json()
    ticket_id = reg["tickets"][0]["id"]
    qr = client.get(f"/api/v1/tickets/{ticket_id}/qr", headers=guest).json()
    for route, body in (
        ("tickets/verify", {"qr_token": qr["qr_token"]}),
        ("check-in", {"qr_token": qr["qr_token"]}),
        ("check-in/manual", {"ticket_id": ticket_id}),
    ):
        response = client.post(f"{path}/{route}", json=body, headers=other)
        assert response.status_code == 403
    assert client.get(f"{path}/attendance", headers=owner).json() == []


def test_manual_checkin_and_attendance_summary(client, db_session):
    _mk_user(db_session, "org3@example.com", UserRole.ORGANIZER.value)
    _mk_user(db_session, "a3@example.com", UserRole.ATTENDEE.value)
    _mk_user(db_session, "b3@example.com", UserRole.ATTENDEE.value)
    org_h = _login(client, "org3@example.com")
    a_h = _login(client, "a3@example.com")
    b_h = _login(client, "b3@example.com")

    event, tt = _seed_event(client, db_session, org_h)

    r1 = client.post(
        f"/api/v1/events/{event['id']}/register",
        json={"ticket_type_id": tt["id"], "quantity": 2},
        headers=a_h,
    ).json()
    client.post(
        f"/api/v1/events/{event['id']}/register",
        json={"ticket_type_id": tt["id"], "quantity": 1},
        headers=b_h,
    )
    t1 = r1["tickets"][0]["id"]

    manual = client.post(
        f"/api/v1/events/{event['id']}/check-in/manual",
        json={"ticket_id": t1},
        headers=org_h,
    )
    assert manual.status_code == 200, manual.text

    # One guest has entered on a two-ticket booking. Cancelling the whole
    # booking must not resell that seat or invalidate the attendance record.
    cancel = client.post(f"/api/v1/registrations/{r1['id']}/cancel", headers=a_h)
    assert cancel.status_code == 409
    detail = client.get(f"/api/v1/events/{event['id']}", headers=org_h).json()
    assert detail["available_seats"] == 7
    stats = client.get("/api/v1/attendee/dashboard", headers=a_h).json()["stats"]
    assert stats["tickets"] == 1

    summary = client.get(
        f"/api/v1/events/{event['id']}/attendance/summary", headers=org_h
    )
    assert summary.status_code == 200
    body = summary.json()
    assert body["total_confirmed_registrations"] == 2
    assert body["total_issued_tickets"] == 3
    assert body["total_checked_in"] == 1
    assert body["remaining_eligible_tickets"] == 2

    export = client.get(
        f"/api/v1/events/{event['id']}/attendance/export", headers=org_h
    )
    assert export.status_code == 200
    assert "ticket_number" in export.text
    assert str(t1) in export.text
