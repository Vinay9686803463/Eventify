from datetime import UTC, datetime, timedelta

from app.core.security import hash_password
from app.models.user import User, UserRole


def _make_user(db_session, email: str, role: UserRole) -> User:
    user = User(
        full_name=f"{role.value.title()} User",
        email=email,
        password_hash=hash_password("StrongPassword123"),
        role=role.value,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    return user


def _auth_headers(client, email: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123"},
    )
    assert response.status_code == 200, response.text

    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _admin_headers(client, db_session):
    _make_user(db_session, "admin@example.com", UserRole.ADMIN)
    return _auth_headers(client, "admin@example.com")


def _organizer_headers(client, db_session, email="organizer@example.com"):
    _make_user(db_session, email, UserRole.ORGANIZER)
    return _auth_headers(client, email)


def _attendee_headers(client, db_session, email="attendee@example.com"):
    _make_user(db_session, email, UserRole.ATTENDEE)
    return _auth_headers(client, email)


def _create_category(client, headers, name="Technology") -> dict:
    response = client.post(
        "/api/v1/categories",
        json={"name": name, "description": "Technology events"},
        headers=headers,
    )
    assert response.status_code == 201, response.text

    return response.json()


def _create_venue(client, headers, name="Convention Centre") -> dict:
    response = client.post(
        "/api/v1/venues",
        json={
            "name": name,
            "address": "1 Main Street",
            "city": "Bengaluru",
            "state": "Karnataka",
            "country": "India",
            "postal_code": "560001",
            "capacity": 500,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text

    return response.json()


def _event_payload(
    category_id: int,
    *,
    venue_id: int | None = None,
    title: str = "Future of Technology",
    **overrides,
) -> dict:
    now = datetime.now(UTC)
    payload = {
        "title": title,
        "description": "A detailed description of the event.",
        "short_description": "A short summary",
        "event_type": "physical",
        "start_datetime": (now + timedelta(days=10)).isoformat(),
        "end_datetime": (now + timedelta(days=10, hours=3)).isoformat(),
        "registration_start": (now - timedelta(days=1)).isoformat(),
        "registration_end": (now + timedelta(days=5)).isoformat(),
        "capacity": 100,
        "ticket_price": "0.00",
        "currency": "INR",
        "category_id": category_id,
        "venue_id": venue_id,
    }
    payload.update(overrides)

    return payload


def _create_event(
    client,
    headers,
    payload: dict,
    *,
    publish: bool = False,
) -> dict:
    response = client.post("/api/v1/events", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    event = response.json()

    if publish:
        published = client.post(
            f"/api/v1/events/{event['id']}/publish",
            headers=headers,
        )
        assert published.status_code == 200, published.text
        event = published.json()

    return event


def test_category_and_venue_crud_and_role_enforcement(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    attendee = _attendee_headers(client, db_session)

    created = _create_category(client, admin)
    assert created["slug"] == "technology"

    duplicate = client.post(
        "/api/v1/categories",
        json={"name": "technology"},
        headers=admin,
    )
    assert duplicate.status_code == 409

    assert (
        client.post(
            "/api/v1/categories",
            json={"name": "Music"},
            headers=organizer,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/categories",
            json={"name": "Music"},
            headers=attendee,
        ).status_code
        == 403
    )
    assert client.post("/api/v1/categories", json={"name": "Music"}).status_code == 401

    updated = client.patch(
        f"/api/v1/categories/{created['id']}",
        json={"description": "Updated"},
        headers=admin,
    )
    assert updated.status_code == 200
    assert updated.json()["description"] == "Updated"
    assert client.get(f"/api/v1/categories/{created['id']}").json() == updated.json()

    venue = _create_venue(client, admin)
    duplicate_venue = client.post(
        "/api/v1/venues",
        json={
            "name": "convention centre",
            "address": "2 Other Street",
            "city": "Mumbai",
            "country": "India",
            "capacity": 100,
        },
        headers=admin,
    )
    assert duplicate_venue.status_code == 409
    path = f"/api/v1/venues/{venue['id']}"
    change = {"capacity": 350, "city": "Pune", "is_active": False}
    for headers in (organizer, attendee):
        assert client.patch(path, json=change, headers=headers).status_code == 403
    saved = client.patch(path, json=change, headers=admin)
    assert saved.status_code == 200
    assert change.items() <= saved.json().items()
    assert client.get(path).status_code == 404
    assert client.get(path, headers=admin).json() == saved.json()
    assert client.patch(path, json={"is_active": True}, headers=admin).is_success

    assert (
        client.delete(
            f"/api/v1/categories/{created['id']}", headers=organizer
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/categories/{created['id']}", headers=admin).status_code
        == 204
    )
    assert client.get(f"/api/v1/categories/{created['id']}").status_code == 404
    assert client.get(f"/api/v1/venues/{venue['id']}").status_code == 200


def test_organizer_draft_is_private_until_published(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    other_organizer = _organizer_headers(
        client,
        db_session,
        email="other-organizer@example.com",
    )
    attendee = _attendee_headers(client, db_session)

    category = _create_category(client, admin)
    venue = _create_venue(client, admin)

    denied = client.post(
        "/api/v1/events",
        json=_event_payload(category["id"], venue_id=venue["id"]),
        headers=attendee,
    )
    assert denied.status_code == 403

    event = _create_event(
        client,
        organizer,
        _event_payload(category["id"], venue_id=venue["id"]),
    )
    assert event["status"] == "draft"
    assert event["organizer"]["id"] > 0

    public_list = client.get("/api/v1/events")
    assert public_list.status_code == 200
    assert public_list.json()["total"] == 0

    owner_list = client.get("/api/v1/organizer/events", headers=organizer)
    assert owner_list.status_code == 200
    assert owner_list.json()["total"] == 1

    assert client.get(f"/api/v1/events/{event['id']}").status_code == 404
    for suffix in ("reviews", "reviews/summary", "availability"):
        assert client.get(f"/api/v1/events/{event['id']}/{suffix}").status_code == 404
    assert (
        client.post(f"/api/v1/favorites/{event['id']}", headers=attendee).status_code
        == 404
    )
    assert not client.get("/api/v1/favorites/me", headers=attendee).json()
    assert (
        client.get(
            f"/api/v1/events/{event['id']}",
            headers=other_organizer,
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/events/{event['id']}", headers=admin).status_code == 200

    published = client.post(
        f"/api/v1/events/{event['id']}/publish",
        headers=organizer,
    )
    assert published.status_code == 200
    assert published.json()["status"] == "published"

    public_list = client.get("/api/v1/events")
    assert public_list.json()["total"] == 1
    assert client.get(f"/api/v1/events/{event['id']}").status_code == 200

    again = client.post(
        f"/api/v1/events/{event['id']}/publish",
        headers=organizer,
    )
    assert again.status_code == 409


def test_online_meeting_url_is_hidden_from_non_managers(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    attendee = _attendee_headers(client, db_session)
    category = _create_category(client, admin)

    event = _create_event(
        client,
        organizer,
        _event_payload(
            category["id"],
            title="Online Summit",
            event_type="online",
            online_meeting_url="https://meet.example.com/private",
        ),
        publish=True,
    )

    public = client.get(f"/api/v1/events/{event['id']}")
    assert public.status_code == 200
    assert public.json()["online_meeting_url"] is None

    as_attendee = client.get(
        f"/api/v1/events/{event['id']}",
        headers=attendee,
    )
    assert as_attendee.json()["online_meeting_url"] is None

    as_owner = client.get(
        f"/api/v1/events/{event['id']}",
        headers=organizer,
    )
    assert as_owner.json()["online_meeting_url"] == ("https://meet.example.com/private")

    as_admin = client.get(
        f"/api/v1/events/{event['id']}",
        headers=admin,
    )
    assert as_admin.json()["online_meeting_url"] == ("https://meet.example.com/private")


def test_event_ownership_prevents_idor(client, db_session):
    admin = _admin_headers(client, db_session)
    owner = _organizer_headers(client, db_session)
    intruder = _organizer_headers(
        client,
        db_session,
        email="intruder@example.com",
    )
    attendee = _attendee_headers(client, db_session)
    category = _create_category(client, admin)

    event = _create_event(
        client,
        owner,
        _event_payload(category["id"]),
        publish=True,
    )

    update = client.patch(
        f"/api/v1/events/{event['id']}",
        json={"title": "Hijacked event"},
        headers=intruder,
    )
    assert update.status_code == 403

    cancel = client.post(
        f"/api/v1/events/{event['id']}/cancel",
        headers=intruder,
    )
    assert cancel.status_code == 403

    delete = client.delete(
        f"/api/v1/events/{event['id']}",
        headers=intruder,
    )
    assert delete.status_code == 403

    attendee_update = client.patch(
        f"/api/v1/events/{event['id']}",
        json={"title": "Attendee edit"},
        headers=attendee,
    )
    assert attendee_update.status_code == 403

    owner_update = client.patch(
        f"/api/v1/events/{event['id']}",
        json={"title": "Owned event updated"},
        headers=owner,
    )
    assert owner_update.status_code == 200
    assert owner_update.json()["title"] == "Owned event updated"


def test_admin_features_events_and_moderates_status(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    category = _create_category(client, admin)

    event = _create_event(client, organizer, _event_payload(category["id"]))

    denied = client.patch(
        f"/api/v1/events/{event['id']}",
        json={"is_featured": True},
        headers=organizer,
    )
    assert denied.status_code == 403

    featured = client.patch(
        f"/api/v1/events/{event['id']}",
        json={"is_featured": True},
        headers=admin,
    )
    assert featured.status_code == 200
    assert featured.json()["is_featured"] is True

    moderated = client.patch(
        f"/api/v1/events/{event['id']}/status",
        json={"status": "completed"},
        headers=admin,
    )
    assert moderated.status_code == 200
    assert moderated.json()["status"] == "completed"

    assert (
        client.delete(
            f"/api/v1/events/{event['id']}",
            headers=admin,
        ).status_code
        == 409
    )

    assert (
        client.patch(
            f"/api/v1/events/{event['id']}/status",
            json={"status": "published"},
            headers=organizer,
        ).status_code
        == 403
    )


def test_delete_semantics_for_events(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    category = _create_category(client, admin)

    draft = _create_event(client, organizer, _event_payload(category["id"]))
    deleted = client.delete(
        f"/api/v1/events/{draft['id']}",
        headers=organizer,
    )
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/events/{draft['id']}").status_code == 404

    published = _create_event(
        client,
        organizer,
        _event_payload(category["id"], title="Published event"),
        publish=True,
    )
    deleted = client.delete(
        f"/api/v1/events/{published['id']}",
        headers=organizer,
    )
    assert deleted.status_code == 204

    cancelled = client.get(
        f"/api/v1/events/{published['id']}",
        headers=organizer,
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert client.get(f"/api/v1/events/{published['id']}").status_code == 404

    ended = _event_payload(
        category["id"],
        title="Ended event",
        start_datetime=(datetime.now(UTC) - timedelta(days=2)).isoformat(),
        end_datetime=(datetime.now(UTC) - timedelta(days=1)).isoformat(),
        registration_start=(datetime.now(UTC) - timedelta(days=4)).isoformat(),
        registration_end=(datetime.now(UTC) - timedelta(days=3)).isoformat(),
    )
    ended_event = _create_event(client, organizer, ended)
    publish = client.post(
        f"/api/v1/events/{ended_event['id']}/publish",
        headers=organizer,
    )
    assert publish.status_code == 400


def test_event_filters_sorting_and_pagination(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    category = _create_category(client, admin)
    venue_a = _create_venue(client, admin, name="Alpha Hall")
    venue_b = client.post(
        "/api/v1/venues",
        json={
            "name": "Beta Hall",
            "address": "9 Beta Road",
            "city": "Mumbai",
            "country": "India",
            "capacity": 200,
        },
        headers=admin,
    )
    assert venue_b.status_code == 201
    venue_b = venue_b.json()

    first = _create_event(
        client,
        organizer,
        _event_payload(
            category["id"],
            venue_id=venue_a["id"],
            title="Alpha Conference",
            ticket_price="100.00",
        ),
        publish=True,
    )
    second = _create_event(
        client,
        organizer,
        _event_payload(
            category["id"],
            venue_id=venue_b["id"],
            title="Beta Conference",
            ticket_price="500.00",
        ),
        publish=True,
    )
    third = _create_event(
        client,
        organizer,
        _event_payload(
            category["id"],
            venue_id=venue_a["id"],
            title="Gamma Workshop",
            ticket_price="250.00",
            event_type="online",
            online_meeting_url="https://meet.example.com/gamma",
        ),
        publish=True,
    )

    by_city = client.get("/api/v1/events", params={"city": "mumbai"})
    assert by_city.status_code == 200
    assert [item["id"] for item in by_city.json()["items"]] == [second["id"]]

    by_price = client.get(
        "/api/v1/events",
        params={"min_price": "200", "max_price": "600"},
    )
    assert {item["id"] for item in by_price.json()["items"]} == {
        second["id"],
        third["id"],
    }

    by_type = client.get("/api/v1/events", params={"event_type": "online"})
    assert [item["id"] for item in by_type.json()["items"]] == [third["id"]]

    search = client.get("/api/v1/events", params={"q": "Gamma"})
    assert [item["id"] for item in search.json()["items"]] == [third["id"]]

    sorted_desc = client.get(
        "/api/v1/events",
        params={"sort_by": "title", "sort_order": "desc"},
    )
    assert [item["id"] for item in sorted_desc.json()["items"]] == [
        third["id"],
        second["id"],
        first["id"],
    ]

    page = client.get(
        "/api/v1/events",
        params={"page": 1, "page_size": 2, "sort_by": "title"},
    )
    body = page.json()
    assert body["total"] == 3
    assert body["pages"] == 2
    assert len(body["items"]) == 2

    assert (
        client.get(
            "/api/v1/events",
            params={"date_from": "2030-01-01", "date_to": "2020-01-01"},
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/api/v1/events",
            params={"min_price": "100", "max_price": "10"},
        ).status_code
        == 422
    )


def test_event_validation_and_business_rules(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    category = _create_category(client, admin)
    venue = _create_venue(client, admin)
    now = datetime.now(UTC)

    invalid_end = _event_payload(
        category["id"],
        start_datetime=(now + timedelta(days=2)).isoformat(),
        end_datetime=(now + timedelta(days=1)).isoformat(),
    )
    assert (
        client.post(
            "/api/v1/events",
            json=invalid_end,
            headers=organizer,
        ).status_code
        == 422
    )

    online_without_url = _event_payload(
        category["id"],
        event_type="online",
    )
    online_without_url.pop("online_meeting_url", None)
    for invalid_url in (
        "javascript:alert(1)",
        "https://name:secret@host.example/meeting",
        "/\\other.example",
        "https://",
    ):
        bad = client.post(
            "/api/v1/events",
            json={**online_without_url, "online_meeting_url": invalid_url},
            headers=organizer,
        )
        assert bad.status_code == 422 and invalid_url not in bad.text
    assert (
        client.post(
            "/api/v1/events",
            json=online_without_url,
            headers=organizer,
        ).status_code
        == 422
    )

    late_registration = _event_payload(
        category["id"],
        registration_end=(now + timedelta(days=20)).isoformat(),
    )
    assert (
        client.post(
            "/api/v1/events",
            json=late_registration,
            headers=organizer,
        ).status_code
        == 422
    )

    unknown_category = _event_payload(999_999)
    response = client.post(
        "/api/v1/events",
        json=unknown_category,
        headers=organizer,
    )
    assert response.status_code == 400
    assert response.json()["code"] == "bad_request"

    over_capacity = _event_payload(
        category["id"],
        venue_id=venue["id"],
        capacity=venue["capacity"] + 1,
    )
    assert (
        client.post(
            "/api/v1/events",
            json=over_capacity,
            headers=organizer,
        ).status_code
        == 400
    )

    bad_currency = _event_payload(category["id"], currency="RUPEES")
    assert (
        client.post(
            "/api/v1/events",
            json=bad_currency,
            headers=organizer,
        ).status_code
        == 422
    )

    physical_with_url = _event_payload(
        category["id"],
        online_meeting_url="https://meet.example.com/ignored",
    )
    created = client.post(
        "/api/v1/events",
        json=physical_with_url,
        headers=organizer,
    )
    assert created.status_code == 201
    assert created.json()["online_meeting_url"] is None


def test_slug_collisions_are_resolved(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    category = _create_category(client, admin)

    first = _create_event(
        client,
        organizer,
        _event_payload(category["id"], title="Same Title"),
    )
    second = _create_event(
        client,
        organizer,
        _event_payload(category["id"], title="Same Title"),
    )

    assert first["slug"] == "same-title"
    assert second["slug"] == "same-title-2"
    assert first["slug"] != second["slug"]


def test_deleting_referenced_categories_and_venues_deactivates_them(
    client,
    db_session,
):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    category = _create_category(client, admin)
    venue = _create_venue(client, admin)

    event = _create_event(
        client,
        organizer,
        _event_payload(category["id"], venue_id=venue["id"]),
        publish=True,
    )

    assert (
        client.delete(f"/api/v1/categories/{category['id']}", headers=admin).status_code
        == 204
    )
    assert (
        client.delete(f"/api/v1/venues/{venue['id']}", headers=admin).status_code == 204
    )

    assert client.get("/api/v1/categories").json() == []
    assert client.get("/api/v1/venues").json() == []

    inactive_categories = client.get(
        "/api/v1/categories",
        params={"include_inactive": True},
        headers=admin,
    )
    assert inactive_categories.status_code == 200
    assert len(inactive_categories.json()) == 1
    assert inactive_categories.json()[0]["is_active"] is False

    assert (
        client.get(
            "/api/v1/categories",
            params={"include_inactive": True},
            headers=organizer,
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/events/{event['id']}").status_code == 200


def test_public_listing_hides_cancelled_events(client, db_session):
    admin = _admin_headers(client, db_session)
    organizer = _organizer_headers(client, db_session)
    category = _create_category(client, admin)

    event = _create_event(
        client,
        organizer,
        _event_payload(category["id"]),
        publish=True,
    )
    cancelled = client.post(
        f"/api/v1/events/{event['id']}/cancel",
        headers=organizer,
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    assert client.get("/api/v1/events").json()["total"] == 0

    admin_list = client.get("/api/v1/events", headers=admin)
    assert admin_list.status_code == 200
    assert admin_list.json()["total"] == 1

    filtered = client.get(
        "/api/v1/events",
        params={"status": "cancelled"},
        headers=admin,
    )
    assert filtered.json()["total"] == 1

    assert (
        client.get(
            "/api/v1/events",
            params={"status": "cancelled"},
        ).json()["total"]
        == 0
    )
