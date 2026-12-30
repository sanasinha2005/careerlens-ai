from __future__ import annotations

import logging
import threading
import time
from collections import defaultdict, deque

from app.core.config import settings
from app.core.errors import AppError

logger = logging.getLogger(__name__)


class RateLimiter:
    """Sliding-window rate limiter using Redis when configured, else process memory."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._redis_client = None
        self._redis_init_attempted = False

    def _get_redis(self):
        if not settings.REDIS_URL:
            return None
        if not self._redis_init_attempted:
            self._redis_init_attempted = True
            try:
                import redis

                client = redis.Redis.from_url(
                    settings.REDIS_URL,
                    socket_connect_timeout=1.5,
                    socket_timeout=1.5,
                    decode_responses=True,
                )
                client.ping()
                self._redis_client = client
            except Exception as exc:
                logger.warning("Redis unavailable for rate limiting; using in-memory fallback: %s", exc)
                self._redis_client = None
        return self._redis_client

    def check(self, key: str, max_requests: int | None = None, window_seconds: int | None = None) -> None:
        limit = max_requests if max_requests is not None else settings.AUTH_RATE_LIMIT_REQUESTS
        window = window_seconds if window_seconds is not None else settings.AUTH_RATE_LIMIT_WINDOW_SECONDS
        client = self._get_redis()
        if client is not None:
            try:
                redis_key = f"rl:{key}"
                current = client.incr(redis_key)
                if current == 1:
                    client.expire(redis_key, window)
                if current > limit:
                    ttl = max(int(client.ttl(redis_key)), 1)
                    raise AppError(
                        status_code=429,
                        code="RATE_LIMITED",
                        message="Too many requests. Please wait a moment and try again.",
                        headers={"Retry-After": str(ttl)},
                    )
                return
            except AppError:
                raise
            except Exception as exc:
                logger.warning("Redis rate limit check failed; falling back to memory: %s", exc)

        now = time.monotonic()
        cutoff = now - window
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                retry_after = max(int(bucket[0] + window - now), 1)
                raise AppError(
                    status_code=429,
                    code="RATE_LIMITED",
                    message="Too many requests. Please wait a moment and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = RateLimiter()
