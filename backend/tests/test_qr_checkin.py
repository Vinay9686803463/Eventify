from datetime import UTC, datetime, timedelta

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


def _seed_event(client, db_session, organizer_headers):
    now = datetime.now(UTC)
    cat = Category(
        name=f"Cat-{now.timestamp()}",
        slug=f"cat-{now.timestamp()}",
        is_active=True,
    )
    db_session.add(cat)
    db_session.commit()
    db_session.refresh(cat)

    start = now + timedelta(hours=1)
    end = now + timedelta(hours=3)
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

    dup = client.post(
        f"/api/v1/events/{event['id']}/check-in",
        json={"qr_token": token},
        headers=org_h,
    )
    assert dup.status_code == 409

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

    wrong_event = client.post(
        f"/api/v1/events/{event2['id']}/tickets/verify",
        json={"qr_token": token},
        headers=org_h,
    )
    assert wrong_event.status_code == 409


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
        json={"ticket_type_id": tt["id"], "quantity": 1},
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

    summary = client.get(
        f"/api/v1/events/{event['id']}/attendance/summary", headers=org_h
    )
    assert summary.status_code == 200
    body = summary.json()
    assert body["total_issued_tickets"] == 2
    assert body["total_checked_in"] == 1
    assert body["remaining_eligible_tickets"] == 1

    export = client.get(
        f"/api/v1/events/{event['id']}/attendance/export", headers=org_h
    )
    assert export.status_code == 200
    assert "ticket_number" in export.text
    assert str(t1) in export.text
