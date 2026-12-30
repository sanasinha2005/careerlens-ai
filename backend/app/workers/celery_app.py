from __future__ import annotations

from celery import Celery

from app.core.config import settings

broker_url = settings.CELERY_BROKER_URL or "amqp://guest:guest@127.0.0.1:5672//"
result_backend = settings.CELERY_RESULT_BACKEND or None

celery_app = Celery(
    "careerlens",
    broker=broker_url,
    backend=result_backend,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    worker_concurrency=1,
    task_default_queue="careerlens.analysis",
    task_default_delivery_mode="persistent",
    task_soft_time_limit=120,
    task_time_limit=180,
    broker_connection_retry_on_startup=True,
    broker_connection_timeout=3,
    task_publish_retry=False,
)
