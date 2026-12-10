from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from typing import Any, Protocol


class RateLimiter(Protocol):
    def allow(self, key: str, limit: int, window: int) -> bool: ...


class InMemoryRateLimiter:
    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, limit: int, window: int) -> bool:
        now = time.time()
        q = self._buckets[key]
        while q and now - q[0] > window:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(now)
        return True


class RedisRateLimiter:
    """Adapter interface. Requires redis client; not configured by default."""

    def __init__(self, client: Any) -> None:  # type: ignore[name-defined]
        self._client = client

    def allow(self, key: str, limit: int, window: int) -> bool:
        # Simple fixed-window counter using INCR + EXPIRE
        try:
            pipe = self._client.pipeline()
            pipe.incr(key)
            pipe.expire(key, window, nx=True)
            results = pipe.execute()
            count = results[0]
            return int(count) <= limit
        except Exception:
            # Fail closed in production if backend unavailable
            if os.environ.get("NEXUS_ENV", "development").lower() == "production":
                return False
            return True


def get_rate_limiter() -> RateLimiter:
    url = os.environ.get("NEXUS_REDIS_URL")
    if url:
        try:
            import redis

            return RedisRateLimiter(redis.from_url(url))
        except Exception:
            pass
    return InMemoryRateLimiter()


_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def check(key: str, limit: int = 10, window: int = 60) -> bool:
    return get_rate_limiter().allow(key, limit, window)