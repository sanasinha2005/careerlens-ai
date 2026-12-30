from __future__ import annotations

import json
import logging
from typing import Any

from app.core.config import settings

logger = logging.getLogger(__name__)


class CacheService:
    """Optional owner-scoped Redis cache with graceful no-op fallback."""

    def __init__(self) -> None:
        self._client = None
        self._init_attempted = False

    def _get_client(self):
        if not settings.REDIS_URL:
            return None
        if not self._init_attempted:
            self._init_attempted = True
            try:
                import redis

                client = redis.Redis.from_url(
                    settings.REDIS_URL,
                    socket_connect_timeout=1.5,
                    socket_timeout=1.5,
                    decode_responses=True,
                )
                client.ping()
                self._client = client
            except Exception as exc:
                logger.warning("Redis cache unavailable; running without cache: %s", exc)
                self._client = None
        return self._client

    def get_json(self, key: str) -> Any | None:
        client = self._get_client()
        if client is None:
            return None
        try:
            raw = client.get(key)
            return json.loads(raw) if raw is not None else None
        except Exception as exc:
            logger.debug("Cache get failed for %s: %s", key, exc)
            return None

    def set_json(self, key: str, value: Any, ttl_seconds: int = 60) -> None:
        client = self._get_client()
        if client is None:
            return
        try:
            client.setex(key, ttl_seconds, json.dumps(value))
        except Exception as exc:
            logger.debug("Cache set failed for %s: %s", key, exc)

    def delete(self, *keys: str) -> None:
        client = self._get_client()
        if client is None or not keys:
            return
        try:
            client.delete(*keys)
        except Exception as exc:
            logger.debug("Cache delete failed: %s", exc)

    @staticmethod
    def dashboard_key(user_id: int) -> str:
        return f"careerlens:user:{user_id}:dashboard_summary"


cache_service = CacheService()
