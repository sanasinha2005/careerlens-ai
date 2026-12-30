from __future__ import annotations

import logging

from sqlalchemy.exc import OperationalError

from app.db.session import SessionLocal
from app.services.analysis_runner import execute_analysis
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


@celery_app.task(
    bind=True,
    name="careerlens.run_analysis",
    max_retries=3,
    default_retry_delay=5,
)
def run_analysis_task(self, analysis_id: int) -> dict:
    """Durable Celery task processing a single analysis ID (no raw resume/JD text on the broker)."""
    logger.info("Worker received analysis_id=%s attempt=%s", analysis_id, self.request.retries + 1)
    db = SessionLocal()
    try:
        analysis = execute_analysis(db, analysis_id)
        if analysis is None:
            return {"analysis_id": analysis_id, "status": "missing"}
        return {"analysis_id": analysis.id, "status": analysis.status}
    except OperationalError as exc:
        logger.warning("Transient DB error for analysis_id=%s; retrying", analysis_id)
        countdown = min(60, 5 * (2 ** self.request.retries))
        raise self.retry(exc=exc, countdown=countdown)
    except Exception as exc:
        logger.exception("Permanent failure processing analysis_id=%s", analysis_id)
        return {"analysis_id": analysis_id, "status": "failed", "error": type(exc).__name__}
    finally:
        db.close()
