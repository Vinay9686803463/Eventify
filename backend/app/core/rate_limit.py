"""In-process sliding-window rate limiting foundation.

The limiter is intentionally dependency-free. It is suitable for a single
Uvicorn worker and for tests. Deployments with multiple workers should swap
the storage for a shared backend (for example Redis) while keeping the same
``rate_limit`` dependency interface.
"""

import math
import threading
import time
from collections import OrderedDict, deque
from dataclasses import dataclass, field
from ipaddress import IPv6Address, ip_address

from fastapi import HTTPException, Request, status

from app.core.config import settings

_MAX_TRACKED_KEYS = 10_000


@dataclass
class SlidingWindowRateLimiter:
    max_attempts: int
    window_seconds: float
    _events: OrderedDict[str, deque[float]] = field(default_factory=OrderedDict)
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def hit(self, key: str, *, now: float | None = None) -> float | None:
        """Record an attempt.

        Returns ``None`` when the attempt is allowed, otherwise the number of
        seconds the caller should wait before retrying.
        """
        with self._lock:
            current = time.monotonic() if now is None else now
            cutoff = current - self.window_seconds
            self._prune(current)
            if key not in self._events and len(self._events) >= _MAX_TRACKED_KEYS:
                # Preserve active limits. The oldest key expires first.
                oldest = next(iter(self._events.values()))
                return oldest[-1] + self.window_seconds - current

            bucket = self._events.setdefault(key, deque())

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_attempts:
                return max(0.0, bucket[0] + self.window_seconds - current)

            bucket.append(current)
            self._events.move_to_end(key)
            return None

    def reset(self) -> None:
        with self._lock:
            self._events.clear()

    def _prune(self, current: float) -> None:
        if len(self._events) < _MAX_TRACKED_KEYS:
            return

        cutoff = current - self.window_seconds
        while self._events and next(iter(self._events.values()))[-1] <= cutoff:
            self._events.popitem(last=False)


auth_rate_limiter = SlidingWindowRateLimiter(
    max_attempts=settings.auth_rate_limit_attempts,
    window_seconds=settings.auth_rate_limit_window_seconds,
)
api_rate_limiter = SlidingWindowRateLimiter(
    max_attempts=settings.api_rate_limit_attempts,
    window_seconds=settings.api_rate_limit_window_seconds,
)


def _address(raw: str):
    if "%" in raw:
        raise ValueError("Scoped addresses are not forwarded client IPs")
    addr = ip_address(raw.strip())
    if isinstance(addr, IPv6Address) and addr.ipv4_mapped:
        return addr.ipv4_mapped
    return addr


def _client_ip(request: Request) -> str:
    """Use the socket peer unless a configured proxy appended a client IP.

    Run Uvicorn with --no-proxy-headers so it preserves the actual socket peer.
    Stop at the nearest untrusted address, ignoring all user-controlled prefixes.
    """
    peer = request.client.host if request.client else "unknown"
    try:
        addr = _address(peer)
    except ValueError:
        return peer
    networks = settings.trusted_proxies
    if not any(addr in net for net in networks):
        return str(addr)
    for header in reversed(request.headers.getlist("x-forwarded-for")):
        for hop in reversed(header.split(",")):
            try:
                candidate = _address(hop)
            except ValueError:
                return str(addr)
            if not any(candidate in net for net in networks):
                return str(candidate)
    return str(addr)


def _client_key(request: Request, scope: str) -> str:
    # Varying a resource ID must not buy a fresh allowance.
    path = getattr(request.scope.get("route"), "path", request.url.path)
    return f"{scope}:{request.method}:{path}:{_client_ip(request)}"


def _enforce(
    request: Request,
    *,
    enabled: bool,
    limiter: SlidingWindowRateLimiter,
    scope: str,
    detail: str,
) -> None:
    if not enabled:
        return
    retry_after = limiter.hit(_client_key(request, scope))
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=detail,
            headers={"Retry-After": str(max(1, math.ceil(retry_after)))},
        )


def rate_limit(request: Request) -> None:
    """FastAPI dependency that rate-limits authentication endpoints."""
    _enforce(
        request,
        enabled=settings.auth_rate_limit_enabled,
        limiter=auth_rate_limiter,
        scope="auth",
        detail="Too many authentication attempts. Please try again later.",
    )


def rate_limit_api(request: Request) -> None:
    """FastAPI dependency for public/authenticated write endpoints."""
    _enforce(
        request,
        enabled=settings.api_rate_limit_enabled,
        limiter=api_rate_limiter,
        scope="api",
        detail="Too many requests. Please try again later.",
    )
