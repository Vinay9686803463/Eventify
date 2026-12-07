"""In-process sliding-window rate limiting foundation.

The limiter is intentionally dependency-free. It is suitable for a single
Uvicorn worker and for tests. Deployments with multiple workers should swap
the storage for a shared backend (for example Redis) while keeping the same
``rate_limit`` dependency interface.
"""

import math
import threading
import time
from collections import deque
from dataclasses import dataclass, field

from fastapi import HTTPException, Request, status

from app.core.config import settings

_MAX_TRACKED_KEYS = 10_000


@dataclass
class SlidingWindowRateLimiter:
    max_attempts: int
    window_seconds: float
    _events: dict[str, deque[float]] = field(default_factory=dict)
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def hit(self, key: str, *, now: float | None = None) -> float | None:
        """Record an attempt.

        Returns ``None`` when the attempt is allowed, otherwise the number of
        seconds the caller should wait before retrying.
        """
        current = time.monotonic() if now is None else now
        cutoff = current - self.window_seconds

        with self._lock:
            self._prune(current)

            bucket = self._events.setdefault(key, deque())

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_attempts:
                return max(0.0, bucket[0] + self.window_seconds - current)

            bucket.append(current)
            return None

    def reset(self) -> None:
        with self._lock:
            self._events.clear()

    def _prune(self, current: float) -> None:
        if len(self._events) < _MAX_TRACKED_KEYS:
            return

        cutoff = current - self.window_seconds
        stale_keys = [
            key
            for key, bucket in self._events.items()
            if not bucket or bucket[-1] <= cutoff
        ]

        for key in stale_keys:
            self._events.pop(key, None)


auth_rate_limiter = SlidingWindowRateLimiter(
    max_attempts=settings.auth_rate_limit_attempts,
    window_seconds=settings.auth_rate_limit_window_seconds,
)


def _client_key(request: Request) -> str:
    client = request.client.host if request.client else "unknown"
    return f"{request.url.path}:{client}"


def rate_limit(request: Request) -> None:
    """FastAPI dependency that rate-limits authentication endpoints."""
    if not settings.auth_rate_limit_enabled:
        return

    retry_after = auth_rate_limiter.hit(_client_key(request))

    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please try again later.",
            headers={
                "Retry-After": str(max(1, math.ceil(retry_after))),
            },
        )
