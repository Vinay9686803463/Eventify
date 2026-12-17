"""Sliding-window rate limiting.

Default store is in-process memory (single worker / local dev). Production
serverless can use Upstash Redis REST for distributed limits. When Upstash is
selected, Redis errors fail closed (429/503) rather than silently bypassing.
"""

import logging
import math
import threading
import time
import uuid
from collections import OrderedDict, deque
from dataclasses import dataclass, field
from ipaddress import IPv6Address, ip_address

import httpx
from fastapi import HTTPException, Request, status

from app.core.config import settings

logger = logging.getLogger(__name__)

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


_UPSTASH_SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_after = window
  if #oldest >= 2 then
    retry_after = tonumber(oldest[2]) + window - now
  end
  if retry_after < 0 then retry_after = 0 end
  return retry_after
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, math.floor(window + 1000))
return 0
"""


@dataclass
class UpstashSlidingWindowRateLimiter:
    max_attempts: int
    window_seconds: float
    prefix: str = "rl"

    def _key(self, key: str) -> str:
        return f"{self.prefix}:{key}"

    def hit(self, key: str, *, now: float | None = None) -> float | None:
        url = (settings.upstash_redis_rest_url or "").rstrip("/")
        token = settings.upstash_redis_rest_token or ""
        if not url or not token:
            # Misconfiguration: fail closed.
            logger.error("Upstash rate limit store selected but not configured")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Rate limiting service unavailable. Please try again later.",
            )
        now_ms = int((time.time() if now is None else now) * 1000)
        window_ms = int(self.window_seconds * 1000)
        member = f"{now_ms}:{uuid.uuid4().hex}"
        payload = [
            "EVAL",
            _UPSTASH_SLIDING_WINDOW_LUA,
            1,
            self._key(key),
            now_ms,
            window_ms,
            self.max_attempts,
            member,
        ]
        try:
            resp = httpx.post(
                url,
                headers={"Authorization": f"Bearer {token}"},
                json=payload,
                timeout=5.0,
            )
            resp.raise_for_status()
            data = resp.json()
        except HTTPException:
            raise
        except Exception:
            logger.warning("Upstash rate limit check failed; failing closed")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Rate limiting service unavailable. Please try again later.",
            ) from None

        result = data.get("result") if isinstance(data, dict) else None
        try:
            retry_after_ms = float(result)
        except (TypeError, ValueError):
            logger.warning("Upstash rate limit returned invalid result; failing closed")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Rate limiting service unavailable. Please try again later.",
            ) from None
        if retry_after_ms <= 0:
            return None
        return retry_after_ms / 1000.0

    def reset(self) -> None:
        # No-op: distributed store is not cleared by tests; memory used in tests.
        return None


def _build_limiter(*, max_attempts: int, window_seconds: float, prefix: str):
    if settings.rate_limit_store == "upstash":
        return UpstashSlidingWindowRateLimiter(
            max_attempts=max_attempts,
            window_seconds=window_seconds,
            prefix=prefix,
        )
    return SlidingWindowRateLimiter(
        max_attempts=max_attempts,
        window_seconds=window_seconds,
    )


auth_rate_limiter = _build_limiter(
    max_attempts=settings.auth_rate_limit_attempts,
    window_seconds=settings.auth_rate_limit_window_seconds,
    prefix="auth",
)
api_rate_limiter = _build_limiter(
    max_attempts=settings.api_rate_limit_attempts,
    window_seconds=settings.api_rate_limit_window_seconds,
    prefix="api",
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
    For dynamic-proxy platforms (Vercel), TRUSTED_PROXY_HOPS trusts N rightmost
    XFF hops when no trusted CIDR matches the peer.
    """
    peer = request.client.host if request.client else "unknown"
    try:
        addr = _address(peer)
    except ValueError:
        return peer
    networks = settings.trusted_proxies
    if any(addr in net for net in networks):
        for header in reversed(request.headers.getlist("x-forwarded-for")):
            for hop in reversed(header.split(",")):
                try:
                    candidate = _address(hop)
                except ValueError:
                    return str(addr)
                if not any(candidate in net for net in networks):
                    return str(candidate)
        return str(addr)

    hops = settings.trusted_proxy_hops
    if hops > 0:
        values: list[str] = []
        for header in request.headers.getlist("x-forwarded-for"):
            for hop in header.split(","):
                hop = hop.strip()
                if hop:
                    values.append(hop)
        if values:
            # Trust N rightmost hops added by platform proxies; client is the one
            # immediately before those trusted hops.
            index = max(0, len(values) - hops - 1)
            try:
                return str(_address(values[index]))
            except ValueError:
                return str(addr)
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
