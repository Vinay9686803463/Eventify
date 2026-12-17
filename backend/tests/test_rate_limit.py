import pytest

from app.core import rate_limit as rate_limit_module
from app.core.rate_limit import SlidingWindowRateLimiter


def test_sliding_window_allows_attempts_within_limit():
    limiter = SlidingWindowRateLimiter(max_attempts=2, window_seconds=10)

    assert limiter.hit("key", now=0) is None
    assert limiter.hit("key", now=1) is None


def test_sliding_window_returns_retry_after_when_exceeded():
    limiter = SlidingWindowRateLimiter(max_attempts=2, window_seconds=10)

    limiter.hit("key", now=0)
    limiter.hit("key", now=1)

    retry_after = limiter.hit("key", now=2)

    assert retry_after == pytest.approx(8.0)


def test_sliding_window_expires_old_attempts():
    limiter = SlidingWindowRateLimiter(max_attempts=1, window_seconds=10)

    assert limiter.hit("key", now=0) is None
    assert limiter.hit("key", now=5) is not None
    assert limiter.hit("key", now=11) is None


def test_limiter_keys_are_independent():
    limiter = SlidingWindowRateLimiter(max_attempts=1, window_seconds=10)

    assert limiter.hit("first", now=0) is None
    assert limiter.hit("second", now=0) is None
    assert limiter.hit("first", now=1) is not None


def test_login_endpoint_returns_429_when_rate_limited(
    client,
    monkeypatch,
):
    monkeypatch.setattr(
        rate_limit_module.settings,
        "auth_rate_limit_enabled",
        True,
    )
    monkeypatch.setattr(
        rate_limit_module,
        "auth_rate_limiter",
        SlidingWindowRateLimiter(max_attempts=1, window_seconds=60),
    )

    payload = {
        "email": "nobody@example.com",
        "password": "WrongPassword123",
    }

    first = client.post("/api/v1/auth/login", json=payload)
    second = client.post("/api/v1/auth/login", json=payload)

    assert first.status_code == 401
    assert second.status_code == 429
    assert second.json()["code"] == "rate_limited"
    assert int(second.headers["retry-after"]) >= 1


def test_email_endpoints_limit_requests_per_route(client, register, login, monkeypatch):
    register()
    headers = {"Authorization": f"Bearer {login().json()['access_token']}"}
    monkeypatch.setattr(rate_limit_module.settings, "auth_rate_limit_enabled", True)
    monkeypatch.setattr(
        rate_limit_module,
        "auth_rate_limiter",
        SlidingWindowRateLimiter(max_attempts=1, window_seconds=60),
    )
    for route, data, status in (
        ("forgot-password", {"email": "missing@example.com"}, 200),
        ("reset-password", {"token": "invalid.token", "new_password": "Pass1234"}, 400),
        ("verify-email/confirm", {"token": "invalid.token"}, 400),
        ("verify-email/request", None, 503),
    ):
        url = f"/api/v1/auth/{route}"
        assert client.post(url, json=data, headers=headers).status_code == status
        second = client.post(url, json=data, headers=headers)
        assert second.status_code == 429
        assert int(second.headers["retry-after"]) >= 1


def test_api_write_endpoint_returns_429_when_rate_limited(
    client, register, monkeypatch
):
    monkeypatch.setattr(rate_limit_module.settings, "api_rate_limit_enabled", True)
    monkeypatch.setattr(
        rate_limit_module,
        "api_rate_limiter",
        SlidingWindowRateLimiter(max_attempts=1, window_seconds=60),
    )
    register(email="rateapi@example.com")
    # Use favorites (auth required) as a representative API-rate-limited write.
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "rateapi@example.com", "password": "StrongPassword123"},
    ).json()
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    first = client.post("/api/v1/favorites/999999", headers=headers)
    second = client.post("/api/v1/favorites/999999", headers=headers)
    assert first.status_code in (404, 201)
    assert second.status_code == 429
    assert second.json()["code"] == "rate_limited"


def test_api_rate_limit_uses_x_forwarded_for(client, register, monkeypatch):
    monkeypatch.setattr(rate_limit_module.settings, "api_rate_limit_enabled", True)
    monkeypatch.setattr(
        rate_limit_module,
        "api_rate_limiter",
        SlidingWindowRateLimiter(max_attempts=1, window_seconds=60),
    )
    register(email="xff@example.com")
    token = client.post(
        "/api/v1/auth/login",
        json={"email": "xff@example.com", "password": "StrongPassword123"},
    ).json()["access_token"]
    h1 = {"Authorization": f"Bearer {token}", "X-Forwarded-For": "1.2.3.4"}
    h2 = {"Authorization": f"Bearer {token}", "X-Forwarded-For": "5.6.7.8"}
    assert client.post("/api/v1/favorites/999999", headers=h1).status_code in (404, 201)
    # different forwarded IP should get its own bucket
    assert client.post("/api/v1/favorites/999999", headers=h2).status_code in (404, 201)
