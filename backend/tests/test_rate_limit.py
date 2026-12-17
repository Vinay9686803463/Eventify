from concurrent.futures import ThreadPoolExecutor

import anyio
import pytest
from fastapi import HTTPException, Request
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core import rate_limit as rate_limit_module
from app.core.config import Settings
from app.core.rate_limit import SlidingWindowRateLimiter
from main import app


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


def test_full_limiter_preserves_live_buckets_and_recovers(monkeypatch):
    monkeypatch.setattr(rate_limit_module, "_MAX_TRACKED_KEYS", 2)
    limiter = SlidingWindowRateLimiter(2, 10)
    for when, key in enumerate(["first", "second", "first"]):
        assert limiter.hit(key, now=when) is None
    assert limiter.hit("unknown", now=3) == 8
    assert limiter.hit("first", now=4) == 6
    assert limiter.hit("unknown", now=11) is None
    assert limiter.hit("first", now=12) is None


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


def test_spoofed_xff_is_ignored_for_untrusted_peer(client, register, monkeypatch):
    monkeypatch.setattr(rate_limit_module.settings, "api_rate_limit_enabled", True)
    monkeypatch.setattr(rate_limit_module.settings, "trusted_proxies_raw", "")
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
    second = client.post("/api/v1/favorites/999998", headers=h2)
    assert second.status_code == 429


def test_xff_used_only_for_trusted_proxy(client, register, monkeypatch):
    monkeypatch.setattr(rate_limit_module.settings, "api_rate_limit_enabled", True)
    monkeypatch.setattr(
        rate_limit_module.settings, "trusted_proxies_raw", "10.20.0.0/16"
    )
    monkeypatch.setattr(
        rate_limit_module,
        "api_rate_limiter",
        SlidingWindowRateLimiter(max_attempts=1, window_seconds=60),
    )
    register(email="xff2@example.com")
    token = client.post(
        "/api/v1/auth/login",
        json={"email": "xff2@example.com", "password": "StrongPassword123"},
    ).json()["access_token"]
    proxy = TestClient(app, client=("10.20.0.9", 5001))

    def post(chain):
        return proxy.post(
            "/api/v1/favorites/999999",
            headers={"Authorization": f"Bearer {token}", "X-Forwarded-For": chain},
        )

    assert post("1.2.3.4, 192.0.2.1, 10.20.0.8").status_code == 404
    assert post("5.6.7.8, 192.0.2.1, 10.20.0.8").status_code == 429
    assert post("192.0.2.2, 10.20.0.8").status_code == 404
    proxy.close()


@pytest.mark.parametrize(
    "peer,headers,expected",
    [
        ("192.0.2.1", ["198.51.100.9"], "192.0.2.1"),
        ("10.0.0.1", ["198.51.100.9", "192.0.2.2, 10.0.0.2"], "192.0.2.2"),
        ("10.0.0.1", ["198.51.100.9, invalid, 10.0.0.2"], "10.0.0.1"),
        ("10.0.0.1", ["198.51.100.9,"], "10.0.0.1"),
        ("10.0.0.1", ["::ffff:192.0.2.2"], "192.0.2.2"),
        ("2001:db8::1", ["2001:db8:1::01, 10.0.0.2"], "2001:db8:1::1"),
        ("2001:db8::1", ["2001:db8:1::1%zone"], "2001:db8::1"),
    ],
)
def test_forwarded_chain(monkeypatch, peer, headers, expected):
    monkeypatch.setattr(
        rate_limit_module.settings, "trusted_proxies_raw", "10.0.0.0/24,2001:db8::/64"
    )
    request = Request(
        {
            "type": "http",
            "client": (peer, 1500),
            "headers": [(b"x-forwarded-for", h.encode()) for h in headers],
        }
    )
    assert rate_limit_module._client_ip(request) == expected


def test_uvicorn_proxy_headers_and_app_trust_set_must_agree(monkeypatch):
    """With Uvicorn proxy headers enabled, its normalized peer replaces the
    socket peer. If that normalized peer is then trusted by the app's own
    TRUSTED_PROXIES, a spoofable leftmost hop would be re-parsed and could
    rotate rate-limit buckets. Verify the two trust sets must not overlap in a
    way that re-trusts Uvicorn's already-normalized client. The supported
    deployment uses ``--no-proxy-headers`` and trusts proxies only in the app,
    so Uvicorn never rewrites the peer and client spoofing is impossible.
    """
    from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

    monkeypatch.setattr(
        rate_limit_module.settings, "trusted_proxies_raw", "127.0.0.1/32"
    )
    captured = {}

    async def downstream(scope, _receive, _send):
        captured["scope"] = scope

    middleware = ProxyHeadersMiddleware(downstream, trusted_hosts=["127.0.0.1"])

    async def run():
        await middleware(
            {
                "type": "http",
                "client": ("127.0.0.1", 5000),
                "headers": [(b"x-forwarded-for", b"198.51.100.7, 10.0.0.5")],
            },
            None,
            None,
        )

    anyio.run(run)
    request = Request(captured["scope"])
    # Uvicorn chose the first untrusted hop from the right (10.0.0.5), NOT the
    # user-controlled leftmost value (198.51.100.7).
    assert request.client.host == "10.0.0.5"
    # The normalized peer is not in the app's trusted set, so the app returns
    # it verbatim and never re-parses the spoofable XFF chain.
    assert rate_limit_module._client_ip(request) == "10.0.0.5"


@pytest.mark.parametrize("network", ["*", "0.0.0.0/0", "::/0", "example.com"])
def test_invalid_proxy_configuration(network):
    with pytest.raises(ValidationError, match="TRUSTED_PROXIES"):
        Settings(_env_file=None, TRUSTED_PROXIES=network)


def test_concurrent_limit_and_expiry():
    limiter = SlidingWindowRateLimiter(5, 10)
    with ThreadPoolExecutor(max_workers=12) as pool:
        attempts = list(pool.map(lambda _: limiter.hit("one", now=0), range(100)))
    assert attempts.count(None) == 5
    assert attempts.count(10) == 95
    assert limiter.hit("one", now=10) is None


def test_upstash_rate_limit_allows_and_blocks(monkeypatch):
    monkeypatch.setattr(rate_limit_module.settings, "rate_limit_store", "upstash")
    monkeypatch.setattr(
        rate_limit_module.settings,
        "upstash_redis_rest_url",
        "https://example.upstash.io",
    )
    monkeypatch.setattr(rate_limit_module.settings, "upstash_redis_rest_token", "token")
    limiter = rate_limit_module.UpstashSlidingWindowRateLimiter(2, 60, prefix="test")

    class R:
        def __init__(self, result):
            self._result = result

        def raise_for_status(self):
            return None

        def json(self):
            return {"result": self._result}

    calls = iter([0, 0, 5000])
    monkeypatch.setattr(rate_limit_module.httpx, "post", lambda *a, **k: R(next(calls)))
    assert limiter.hit("k") is None
    assert limiter.hit("k") is None
    blocked = limiter.hit("k")
    assert blocked is not None and 0 < blocked <= 5


def test_upstash_rate_limit_fails_closed_when_unavailable(monkeypatch):
    monkeypatch.setattr(rate_limit_module.settings, "rate_limit_store", "upstash")
    monkeypatch.setattr(
        rate_limit_module.settings,
        "upstash_redis_rest_url",
        "https://example.upstash.io",
    )
    monkeypatch.setattr(rate_limit_module.settings, "upstash_redis_rest_token", "token")
    limiter = rate_limit_module.UpstashSlidingWindowRateLimiter(2, 60, prefix="test")

    def boom(*a, **k):
        raise rate_limit_module.httpx.ConnectError("nope")

    monkeypatch.setattr(rate_limit_module.httpx, "post", boom)
    with pytest.raises(HTTPException) as exc:
        limiter.hit("k")
    assert exc.value.status_code == 503


def test_upstash_requires_config(monkeypatch):
    monkeypatch.setattr(rate_limit_module.settings, "rate_limit_store", "upstash")
    monkeypatch.setattr(rate_limit_module.settings, "upstash_redis_rest_url", "")
    monkeypatch.setattr(rate_limit_module.settings, "upstash_redis_rest_token", "")
    limiter = rate_limit_module.UpstashSlidingWindowRateLimiter(2, 60, prefix="test")
    with pytest.raises(HTTPException) as exc:
        limiter.hit("k")
    assert exc.value.status_code == 503


def test_sensitive_writes_are_throttled_before_data_changes(client, monkeypatch):
    monkeypatch.setattr(rate_limit_module.settings, "api_rate_limit_enabled", True)
    monkeypatch.setattr(
        rate_limit_module, "api_rate_limiter", SlidingWindowRateLimiter(1, 60)
    )
    for method, route in (
        ("PATCH", "/auth/me"),
        ("PATCH", "/auth/users/2"),
        ("POST", "/events"),
        ("POST", "/events/3/tickets/verify"),
        ("POST", "/events/3/check-in"),
        ("POST", "/events/3/check-in/manual"),
        ("POST", "/events/3/register"),
        ("POST", "/events/3/waitlist"),
        ("POST", "/registrations/3/payment-demo"),
        ("DELETE", "/categories/4"),
        ("PATCH", "/venues/4"),
    ):
        url = "/api/v1" + route
        assert client.request(method, url, json={}).status_code == 401
        throttled = client.request(method, url, json={})
        assert throttled.status_code == 429
        assert 0 < int(throttled.headers["Retry-After"]) <= 60
