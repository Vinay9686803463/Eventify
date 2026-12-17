from fastapi import Request

from app.core import rate_limit
from app.core.config import settings


def _request(peer: str, forwarded_for: list[str] | None = None) -> Request:
    headers = []
    for value in forwarded_for or []:
        headers.append((b"x-forwarded-for", value.encode()))
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/login",
        "headers": headers,
        "client": (peer, 12345),
        "query_string": b"",
        "server": ("testserver", 80),
        "scheme": "http",
    }
    return Request(scope)


def test_trusted_proxy_hops_uses_client_before_trusted_hop(monkeypatch):
    monkeypatch.setattr(settings, "trusted_proxies_raw", "")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
    req = _request("76.76.21.21", ["203.0.113.9, 76.76.21.21"])
    # rightmost 1 hop trusted (platform proxy); client is before it
    assert rate_limit._client_ip(req) == "203.0.113.9"


def test_trusted_proxy_hops_zero_ignores_xff(monkeypatch):
    monkeypatch.setattr(settings, "trusted_proxies_raw", "")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 0)
    req = _request("76.76.21.21", ["203.0.113.9, 76.76.21.21"])
    assert rate_limit._client_ip(req) == "76.76.21.21"


def test_trusted_proxy_hops_invalid_falls_back_to_peer(monkeypatch):
    monkeypatch.setattr(settings, "trusted_proxies_raw", "")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
    req = _request("76.76.21.21", ["not-an-ip, 76.76.21.21"])
    assert rate_limit._client_ip(req) == "76.76.21.21"


def test_trusted_proxy_hops_vercel_overwritten_single_client_ip(monkeypatch):
    monkeypatch.setattr(settings, "trusted_proxies_raw", "")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
    # Vercel overwrites XFF and does not forward external/spoofed IPs;
    # the app sees only the real client IP.
    req = _request("10.0.0.5", ["203.0.113.9"])
    assert rate_limit._client_ip(req) == "203.0.113.9"


def test_trusted_proxy_hops_single_value_uses_client(monkeypatch):
    monkeypatch.setattr(settings, "trusted_proxies_raw", "")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
    req = _request("10.0.0.5", ["203.0.113.9"])
    assert rate_limit._client_ip(req) == "203.0.113.9"
