"""Profile/password, admin user management, favorites, notifications."""

from app.models.notification import Notification
from tests.test_registrations import (
    _auth_headers,
    _create_published_event,
    _make_admin,
    _make_organizer,
)


def _register_and_login(client, register, email="member@example.com"):
    resp = register(email=email)
    assert resp.status_code == 201, resp.text
    return _auth_headers(client, email)


def test_profile_update_and_password_change(client, register):
    headers = _register_and_login(client, register)

    resp = client.patch(
        "/api/v1/auth/me", json={"full_name": "Renamed Member"}, headers=headers
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["full_name"] == "Renamed Member"

    # Wrong current password is rejected and the old password keeps working.
    resp = client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "WrongPassword123",
            "new_password": "NewStrongPass123",
        },
        headers=headers,
    )
    assert resp.status_code == 400, resp.text
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "member@example.com", "password": "StrongPassword123"},
        ).status_code
        == 200
    )

    resp = client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "StrongPassword123",
            "new_password": "NewStrongPass123",
        },
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "member@example.com", "password": "StrongPassword123"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "member@example.com", "password": "NewStrongPass123"},
        ).status_code
        == 200
    )


def test_admin_user_listing_and_update(client, db_session, register):
    admin = _make_admin(db_session)
    member_h = _register_and_login(client, register)
    admin_h = _auth_headers(client, "admin@example.com")

    resp = client.get("/api/v1/auth/users", headers=member_h)
    assert resp.status_code == 403, resp.text

    resp = client.get("/api/v1/auth/users?search=member", headers=admin_h)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["total"] == 1
    member_id = body["items"][0]["id"]

    resp = client.patch(
        f"/api/v1/auth/users/{member_id}",
        json={"role": "organizer"},
        headers=admin_h,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["role"] == "organizer"

    # Admin cannot demote/deactivate themselves.
    resp = client.patch(
        f"/api/v1/auth/users/{admin.id}",
        json={"is_active": False},
        headers=admin_h,
    )
    assert resp.status_code == 409, resp.text


def test_favorites_idempotent(client, db_session, register):
    org = _make_organizer(db_session)
    event = _create_published_event(db_session, org.id, capacity=5)
    headers = _register_and_login(client, register)

    resp = client.post(f"/api/v1/favorites/{event.id}", headers=headers)
    assert resp.status_code == 200, resp.text
    first_id = resp.json()["id"]
    assert resp.json()["event_title"] == "Test Event"

    resp = client.post(f"/api/v1/favorites/{event.id}", headers=headers)
    assert resp.status_code == 200, resp.text
    assert resp.json()["id"] == first_id

    resp = client.get("/api/v1/favorites/me", headers=headers)
    assert resp.status_code == 200 and len(resp.json()) == 1

    resp = client.delete(f"/api/v1/favorites/{event.id}", headers=headers)
    assert resp.status_code == 204, resp.text
    resp = client.delete(f"/api/v1/favorites/{event.id}", headers=headers)
    assert resp.status_code == 204, resp.text

    resp = client.get("/api/v1/favorites/me", headers=headers)
    assert resp.json() == []

    resp = client.post("/api/v1/favorites/999999", headers=headers)
    assert resp.status_code == 404, resp.text


def test_notifications_read_flow(client, db_session, register):
    headers = _register_and_login(client, register)
    member_id = client.get("/api/v1/auth/me", headers=headers).json()["id"]

    mine = Notification(
        user_id=member_id,
        type="system",
        title="Hello",
        message="Welcome",
        is_read=False,
    )
    others = Notification(
        user_id=member_id + 100,
        type="system",
        title="Other",
        message="Not yours",
        is_read=False,
    )
    db_session.add_all([mine, others])
    db_session.commit()
    db_session.refresh(mine)

    resp = client.get("/api/v1/notifications/me", headers=headers)
    assert resp.status_code == 200 and len(resp.json()) == 1

    resp = client.post(f"/api/v1/notifications/{mine.id}/read", headers=headers)
    assert resp.status_code == 200 and resp.json()["is_read"] is True

    # Another user's notification is indistinguishable from missing (404).
    resp = client.post(f"/api/v1/notifications/{others.id}/read", headers=headers)
    assert resp.status_code == 404, resp.text

    resp = client.post("/api/v1/notifications/read-all", headers=headers)
    assert resp.status_code == 200 and resp.json()["updated"] == 0
