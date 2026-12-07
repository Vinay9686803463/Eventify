from uuid import UUID

from sqlalchemy import select

from app.models.user import User


def test_register_normalizes_email_and_assigns_customer_role(
    client,
    register,
):
    response = register(
        email="Customer.User@Example.COM",
        full_name="  Customer   User  ",
    )

    assert response.status_code == 201

    data = response.json()

    assert data["email"] == "customer.user@example.com"
    assert data["full_name"] == "Customer User"
    assert data["role"] == "customer"
    assert data["is_active"] is True
    assert isinstance(UUID(data["id"]), UUID)


def test_register_rejects_admin_role_injection(client, db_session):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Malicious User",
            "email": "malicious@example.com",
            "password": "StrongPassword123",
            "role": "admin",
        },
    )

    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"

    user = db_session.scalar(
        select(User).where(User.email == "malicious@example.com")
    )
    assert user is None


def test_register_rejects_duplicate_email_case_insensitively(
    register,
    login,
):
    first = register(email="Duplicate@Example.com")
    second = register(email="duplicate@example.com")

    assert first.status_code == 201
    assert second.status_code == 409
    assert second.json()["code"] == "conflict"


def test_register_rejects_short_password(client):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Short Password",
            "email": "short@example.com",
            "password": "short",
        },
    )

    assert response.status_code == 422


def test_login_returns_access_and_refresh_tokens(client, register, login):
    register()
    response = login()

    assert response.status_code == 200

    data = response.json()

    assert data["token_type"] == "bearer"
    assert data["access_token"]
    assert data["refresh_token"]
    assert data["expires_in"] == 30 * 60

    profile = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )

    assert profile.status_code == 200
    assert profile.json()["email"] == "customer@example.com"


def test_login_rejects_wrong_password(register, login):
    register()
    response = login(password="WrongPassword123")

    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"


def test_login_rejects_unknown_email(login):
    response = login(email="nobody@example.com")

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_inactive_user_cannot_login(db_session, register, login):
    register()

    user = db_session.scalar(
        select(User).where(User.email == "customer@example.com")
    )
    assert user is not None

    user.is_active = False
    db_session.commit()

    response = login()

    assert response.status_code == 401


def test_protected_route_requires_bearer_token(client):
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"


def test_protected_route_rejects_invalid_token(client):
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not-a-real-token"},
    )

    assert response.status_code == 401


def test_refresh_token_issues_new_access_token(client, register, login):
    register()
    tokens = login().json()

    response = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )

    assert response.status_code == 200

    refreshed = response.json()
    assert refreshed["access_token"] != tokens["access_token"]

    profile = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {refreshed['access_token']}"},
    )
    assert profile.status_code == 200


def test_access_token_cannot_be_used_as_refresh_token(
    client,
    register,
    login,
):
    register()
    tokens = login().json()

    response = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["access_token"]},
    )

    assert response.status_code == 401


def test_refresh_rejects_garbage_token(client):
    response = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": "garbage"},
    )

    assert response.status_code == 401


def test_refresh_rejects_deactivated_user(
    client,
    db_session,
    register,
    login,
):
    register()
    tokens = login().json()

    user = db_session.scalar(
        select(User).where(User.email == "customer@example.com")
    )
    assert user is not None
    user.is_active = False
    db_session.commit()

    response = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )

    assert response.status_code == 401


def test_admin_route_requires_admin_role(client, db_session, register, login):
    register()

    customer_login = login()
    customer_token = customer_login.json()["access_token"]

    denied = client.get(
        "/api/v1/auth/admin-check",
        headers={"Authorization": f"Bearer {customer_token}"},
    )
    assert denied.status_code == 403
    assert denied.json()["code"] == "forbidden"

    user = db_session.scalar(
        select(User).where(User.email == "customer@example.com")
    )
    assert user is not None
    user.role = "admin"
    db_session.commit()

    admin_token = login().json()["access_token"]
    allowed = client.get(
        "/api/v1/auth/admin-check",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert allowed.status_code == 200
    assert allowed.json()["role"] == "admin"
