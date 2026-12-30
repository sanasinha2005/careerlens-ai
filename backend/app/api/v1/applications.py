from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.cache import cache_service
from app.core.errors import AppError
from app.db.session import get_db
from app.models.analysis import Analysis
from app.models.application import Application, ApplicationEvent
from app.models.job import Job
from app.models.user import User
from app.schemas.application import (
    ApplicationCreateRequest,
    ApplicationEventResponse,
    ApplicationResponse,
    ApplicationUpdateRequest,
)
from app.utils.time import utc_now

router = APIRouter(prefix="/applications", tags=["Applications"])


def _latest_scores_by_job(db: Session, user_id: int, job_ids: list[int]) -> dict[int, tuple[float | None, int]]:
    if not job_ids:
        return {}
    analyses = db.scalars(
        select(Analysis)
        .where(
            Analysis.user_id == user_id,
            Analysis.job_id.in_(job_ids),
            Analysis.status == "succeeded",
        )
        .order_by(Analysis.created_at.desc(), Analysis.id.desc())
    ).all()
    latest: dict[int, tuple[float | None, int]] = {}
    for a in analyses:
        if a.job_id not in latest:
            latest[a.job_id] = (a.overall_score, a.id)
    return latest


def _to_response(
    app_row: Application,
    latest_map: dict[int, tuple[float | None, int]],
) -> ApplicationResponse:
    score_info = latest_map.get(app_row.job_id)
    return ApplicationResponse(
        id=app_row.id,
        job_id=app_row.job_id,
        job_title=app_row.job.title if app_row.job else "",
        job_company=app_row.job.company if app_row.job else "",
        job_location=app_row.job.location if app_row.job else None,
        job_deadline=app_row.job.deadline if app_row.job else None,
        latest_score=score_info[0] if score_info else None,
        latest_analysis_id=score_info[1] if score_info else None,
        status=app_row.status,  # type: ignore[arg-type]
        applied_at=app_row.applied_at,
        next_interview_at=app_row.next_interview_at,
        notes=app_row.notes,
        events=[ApplicationEventResponse.model_validate(e) for e in app_row.events],
        created_at=app_row.created_at,
        updated_at=app_row.updated_at,
    )


def _get_owned_application(db: Session, user_id: int, app_id: int) -> Application:
    app_row = db.scalar(
        select(Application)
        .options(joinedload(Application.job), joinedload(Application.events))
        .where(Application.id == app_id, Application.user_id == user_id)
    )
    if app_row is None:
        raise AppError(404, "APPLICATION_NOT_FOUND", "Application record not found.")
    return app_row


@router.post("", response_model=ApplicationResponse, status_code=201)
def create_application(
    payload: ApplicationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = db.scalar(select(Job).where(Job.id == payload.job_id, Job.user_id == current_user.id))
    if job is None:
        raise AppError(404, "JOB_NOT_FOUND", "Job description not found.")

    existing = db.scalar(
        select(Application).where(
            Application.user_id == current_user.id,
            Application.job_id == job.id,
        )
    )
    if existing is not None:
        raise AppError(
            409,
            "APPLICATION_EXISTS",
            "An application tracker entry already exists for this job.",
        )

    applied_at = payload.applied_at
    if payload.status in {"applied", "interview", "offer"} and applied_at is None:
        applied_at = utc_now()

    app_row = Application(
        user_id=current_user.id,
        job_id=job.id,
        status=payload.status,
        applied_at=applied_at,
        next_interview_at=payload.next_interview_at,
        notes=payload.notes,
    )
    db.add(app_row)
    db.flush()
    db.add(
        ApplicationEvent(
            application_id=app_row.id,
            previous_status=None,
            new_status=payload.status,
            note="Added to application tracker",
        )
    )
    db.commit()
    db.refresh(app_row)
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    reloaded = _get_owned_application(db, current_user.id, app_row.id)
    latest_map = _latest_scores_by_job(db, current_user.id, [reloaded.job_id])
    return _to_response(reloaded, latest_map)


@router.get("", response_model=list[ApplicationResponse])
def list_applications(
    status: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Application)
        .options(joinedload(Application.job), joinedload(Application.events))
        .where(Application.user_id == current_user.id)
    )
    if status in {"saved", "applied", "interview", "offer", "rejected", "withdrawn"}:
        stmt = stmt.where(Application.status == status)
    rows = db.scalars(
        stmt.order_by(Application.updated_at.desc(), Application.id.desc()).offset(skip).limit(limit)
    ).unique().all()
    latest_map = _latest_scores_by_job(db, current_user.id, [r.job_id for r in rows])
    return [_to_response(r, latest_map) for r in rows]


@router.patch("/{application_id}", response_model=ApplicationResponse)
def update_application(
    application_id: int,
    payload: ApplicationUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_row = _get_owned_application(db, current_user.id, application_id)
    old_status = app_row.status

    if payload.status is not None and payload.status != old_status:
        app_row.status = payload.status
        if payload.status in {"applied", "interview", "offer"} and app_row.applied_at is None and payload.applied_at is None:
            app_row.applied_at = utc_now()
        db.add(
            ApplicationEvent(
                application_id=app_row.id,
                previous_status=old_status,
                new_status=payload.status,
                note=(payload.event_note.strip() if payload.event_note else None) or f"Status changed from {old_status} to {payload.status}",
            )
        )

    if "applied_at" in payload.model_fields_set:
        app_row.applied_at = payload.applied_at
    if "next_interview_at" in payload.model_fields_set:
        app_row.next_interview_at = payload.next_interview_at
    if "notes" in payload.model_fields_set:
        app_row.notes = payload.notes

    db.commit()
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    reloaded = _get_owned_application(db, current_user.id, application_id)
    latest_map = _latest_scores_by_job(db, current_user.id, [reloaded.job_id])
    return _to_response(reloaded, latest_map)


@router.delete("/{application_id}")
def delete_application(
    application_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_row = _get_owned_application(db, current_user.id, application_id)
    db.delete(app_row)
    db.commit()
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return {"status": "deleted", "id": application_id}
