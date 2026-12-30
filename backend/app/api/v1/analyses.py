from __future__ import annotations

import logging

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.cache import cache_service
from app.core.config import settings
from app.core.errors import AppError
from app.db.session import SessionLocal, get_db
from app.models.analysis import Analysis, AnalysisSkill, RoadmapItem
from app.models.job import Job
from app.models.resume import Resume
from app.models.user import User
from app.schemas.analysis import (
    AnalysisAcceptedResponse,
    AnalysisCreateRequest,
    AnalysisDetailResponse,
    AnalysisListItem,
    AnalysisScores,
    AnalysisSkillEntry,
    InterviewQuestionItem,
    ResumeSuggestionItem,
    RoadmapItemResponse,
    RoadmapItemUpdateRequest,
    RoadmapResponse,
)
from app.services.analysis_runner import execute_analysis
from app.services.matching import DISCLAIMER, compute_input_fingerprint
from app.utils.time import utc_now

router = APIRouter(prefix="/analyses", tags=["Analyses"])
logger = logging.getLogger(__name__)


def _run_in_background(analysis_id: int) -> None:
    db = SessionLocal()
    try:
        execute_analysis(db, analysis_id)
    except Exception:
        logger.exception("Background analysis task failed for id=%s", analysis_id)
    finally:
        db.close()


def _dispatch_analysis(db: Session, analysis: Analysis, background_tasks: BackgroundTasks) -> str:
    """
    Dispatch analysis execution according to ASYNC_DISPATCH_MODE.
    - 'sync': execute inline (useful for deterministic unit tests).
    - 'background': FastAPI BackgroundTasks.
    - 'celery': strictly publish analysis_id to RabbitMQ/Celery (fail explicitly if broker is down).
    - 'auto': try Celery when CELERY_BROKER_URL is configured; fall back to BackgroundTasks in dev/test.
    """
    mode = settings.ASYNC_DISPATCH_MODE
    if mode == "sync":
        analysis.dispatch_mode = "sync"
        db.commit()
        execute_analysis(db, analysis.id)
        return "sync"

    if mode == "celery" or (mode == "auto" and settings.CELERY_BROKER_URL):
        try:
            from app.workers.tasks import run_analysis_task

            run_analysis_task.apply_async(args=[analysis.id], queue="careerlens.analysis")
            analysis.dispatch_mode = "celery"
            db.commit()
            return "celery"
        except Exception as exc:
            logger.warning("Celery broker publish failed for analysis_id=%s: %s", analysis.id, exc)
            if mode == "celery" or settings.ENVIRONMENT == "production":
                analysis.status = "failed"
                analysis.error_code = "DISPATCH_FAILED"
                analysis.error_message = (
                    "Background queue is temporarily unavailable. Please retry once the worker service is online."
                )
                analysis.finished_at = utc_now()
                db.commit()
                return "failed"

    analysis.dispatch_mode = "background"
    db.commit()
    background_tasks.add_task(_run_in_background, analysis.id)
    return "background"


def _get_owned_analysis(db: Session, user_id: int, analysis_id: int, *, load_details: bool = False) -> Analysis:
    stmt = select(Analysis).where(Analysis.id == analysis_id, Analysis.user_id == user_id)
    if load_details:
        stmt = stmt.options(
            joinedload(Analysis.resume),
            joinedload(Analysis.job),
            joinedload(Analysis.skills).joinedload(AnalysisSkill.skill),
            joinedload(Analysis.roadmap_items).joinedload(RoadmapItem.skill),
        )
    else:
        stmt = stmt.options(joinedload(Analysis.resume), joinedload(Analysis.job))
    analysis = db.scalar(stmt)
    if analysis is None:
        raise AppError(404, "ANALYSIS_NOT_FOUND", "Analysis not found.")
    return analysis


def _to_list_item(a: Analysis) -> AnalysisListItem:
    return AnalysisListItem(
        id=a.id,
        resume_id=a.resume_id,
        resume_label=(a.resume.label or a.resume.original_filename) if a.resume else f"Resume #{a.resume_id}",
        job_id=a.job_id,
        job_title=a.job.title if a.job else f"Job #{a.job_id}",
        job_company=a.job.company if a.job else "",
        status=a.status,
        overall_score=a.overall_score,
        skill_score=a.skill_score,
        keyword_score=a.keyword_score,
        semantic_score=a.semantic_score,
        method=a.method,
        engine_version=a.engine_version,
        error_code=a.error_code,
        error_message=a.error_message,
        created_at=a.created_at,
        finished_at=a.finished_at,
    )


def _to_detail(a: Analysis) -> AnalysisDetailResponse:
    matched: list[AnalysisSkillEntry] = []
    missing: list[AnalysisSkillEntry] = []
    importance_rank = {"required": 3, "preferred": 2, "unknown": 1}

    for link in a.skills:
        entry = AnalysisSkillEntry(
            name=link.skill.canonical_name if link.skill else "Unknown",
            category=link.skill.category if link.skill else "General",
            importance=link.importance,
            resume_evidence=link.resume_evidence,
            job_evidence=link.job_evidence,
        )
        if link.match_status == "matched":
            matched.append(entry)
        else:
            missing.append(entry)

    matched.sort(key=lambda s: (-importance_rank.get(s.importance, 0), s.name.lower()))
    missing.sort(key=lambda s: (-importance_rank.get(s.importance, 0), s.name.lower()))

    roadmap_total = len(a.roadmap_items)
    roadmap_completed = sum(1 for item in a.roadmap_items if item.completed_at is not None)

    return AnalysisDetailResponse(
        id=a.id,
        resume_id=a.resume_id,
        resume_label=(a.resume.label or a.resume.original_filename) if a.resume else f"Resume #{a.resume_id}",
        job_id=a.job_id,
        job_title=a.job.title if a.job else f"Job #{a.job_id}",
        job_company=a.job.company if a.job else "",
        status=a.status,
        method=a.method,
        engine_version=a.engine_version,
        weights_used=a.weights_json,
        dispatch_mode=a.dispatch_mode,
        scores=AnalysisScores(
            overall=a.overall_score,
            semantic=a.semantic_score,
            skills=a.skill_score,
            keywords=a.keyword_score,
        ),
        matched_skills=matched,
        missing_skills=missing,
        warnings=a.warnings_json or [],
        summary_text=a.summary_text,
        resume_suggestions=[ResumeSuggestionItem(**s) for s in (a.resume_suggestions_json or [])],
        interview_questions=[InterviewQuestionItem(**q) for q in (a.interview_questions_json or [])],
        roadmap_total=roadmap_total,
        roadmap_completed=roadmap_completed,
        disclaimer=DISCLAIMER,
        error_code=a.error_code,
        error_message=a.error_message,
        started_at=a.started_at,
        finished_at=a.finished_at,
        created_at=a.created_at,
    )


@router.post("", response_model=AnalysisAcceptedResponse, status_code=202)
def create_analysis(
    payload: AnalysisCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = db.scalar(
        select(Resume).where(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
    )
    if resume is None:
        raise AppError(404, "RESUME_NOT_FOUND", "Selected resume not found.")
    if resume.parse_status != "ready" or not resume.extracted_text:
        raise AppError(
            422,
            "RESUME_NOT_READY",
            "This resume has no extracted text. Please upload a text-based PDF or paste text manually.",
        )

    job = db.scalar(select(Job).where(Job.id == payload.job_id, Job.user_id == current_user.id))
    if job is None:
        raise AppError(404, "JOB_NOT_FOUND", "Selected job description not found.")

    fingerprint = compute_input_fingerprint(resume.extracted_text, job.description)

    if not payload.force_rerun:
        existing = db.scalar(
            select(Analysis)
            .where(
                Analysis.user_id == current_user.id,
                Analysis.resume_id == resume.id,
                Analysis.job_id == job.id,
                Analysis.input_fingerprint == fingerprint,
                Analysis.status.in_(["queued", "running", "succeeded"]),
            )
            .order_by(Analysis.created_at.desc())
        )
        if existing is not None:
            return AnalysisAcceptedResponse(
                id=existing.id,
                status=existing.status,
                status_url=f"{settings.API_PREFIX}/analyses/{existing.id}",
                reused=True,
                dispatch_mode=existing.dispatch_mode,
            )

    analysis = Analysis(
        user_id=current_user.id,
        resume_id=resume.id,
        job_id=job.id,
        status="queued",
        input_fingerprint=fingerprint,
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    dispatch_mode = _dispatch_analysis(db, analysis, background_tasks)
    db.refresh(analysis)
    cache_service.delete(cache_service.dashboard_key(current_user.id))

    return AnalysisAcceptedResponse(
        id=analysis.id,
        status=analysis.status,
        status_url=f"{settings.API_PREFIX}/analyses/{analysis.id}",
        reused=False,
        dispatch_mode=dispatch_mode,
    )


@router.get("", response_model=list[AnalysisListItem])
def list_analyses(
    status: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Analysis)
        .options(joinedload(Analysis.resume), joinedload(Analysis.job))
        .where(Analysis.user_id == current_user.id)
    )
    if status in {"queued", "running", "succeeded", "failed"}:
        stmt = stmt.where(Analysis.status == status)
    rows = db.scalars(
        stmt.order_by(Analysis.created_at.desc(), Analysis.id.desc()).offset(skip).limit(limit)
    ).all()
    return [_to_list_item(a) for a in rows]


@router.get("/{analysis_id}", response_model=AnalysisDetailResponse)
def get_analysis(
    analysis_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    analysis = _get_owned_analysis(db, current_user.id, analysis_id, load_details=True)
    return _to_detail(analysis)


@router.post("/{analysis_id}/retry", response_model=AnalysisAcceptedResponse, status_code=202)
def retry_analysis(
    analysis_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    analysis = _get_owned_analysis(db, current_user.id, analysis_id)
    if analysis.status not in {"failed", "queued"}:
        return AnalysisAcceptedResponse(
            id=analysis.id,
            status=analysis.status,
            status_url=f"{settings.API_PREFIX}/analyses/{analysis.id}",
            reused=True,
            dispatch_mode=analysis.dispatch_mode,
        )
    analysis.status = "queued"
    analysis.error_code = None
    analysis.error_message = None
    analysis.started_at = None
    analysis.finished_at = None
    db.commit()

    dispatch_mode = _dispatch_analysis(db, analysis, background_tasks)
    db.refresh(analysis)
    return AnalysisAcceptedResponse(
        id=analysis.id,
        status=analysis.status,
        status_url=f"{settings.API_PREFIX}/analyses/{analysis.id}",
        reused=False,
        dispatch_mode=dispatch_mode,
    )


@router.delete("/{analysis_id}")
def delete_analysis(
    analysis_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    analysis = _get_owned_analysis(db, current_user.id, analysis_id)
    db.delete(analysis)
    db.commit()
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return {"status": "deleted", "id": analysis_id}


@router.get("/{analysis_id}/roadmap", response_model=RoadmapResponse)
def get_roadmap(
    analysis_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    analysis = _get_owned_analysis(db, current_user.id, analysis_id, load_details=True)
    items = [
        RoadmapItemResponse(
            id=item.id,
            analysis_id=item.analysis_id,
            skill_name=item.skill.canonical_name if item.skill else None,
            title=item.title,
            description=item.description,
            category=item.category,
            priority=item.priority,
            sequence=item.sequence,
            estimated_effort=item.estimated_effort,
            resource_url=item.resource_url,
            completed=item.completed_at is not None,
            completed_at=item.completed_at,
        )
        for item in analysis.roadmap_items
    ]
    total = len(items)
    completed = sum(1 for i in items if i.completed)
    pct = round((completed / total) * 100.0, 1) if total > 0 else 0.0
    return RoadmapResponse(
        analysis_id=analysis.id,
        job_title=analysis.job.title if analysis.job else "",
        job_company=analysis.job.company if analysis.job else "",
        total=total,
        completed=completed,
        progress_percent=pct,
        items=items,
    )


@router.patch("/{analysis_id}/roadmap/{item_id}", response_model=RoadmapItemResponse)
def update_roadmap_item(
    analysis_id: int,
    item_id: int,
    payload: RoadmapItemUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    analysis = _get_owned_analysis(db, current_user.id, analysis_id)
    item = db.scalar(
        select(RoadmapItem)
        .options(joinedload(RoadmapItem.skill))
        .where(RoadmapItem.id == item_id, RoadmapItem.analysis_id == analysis.id)
    )
    if item is None:
        raise AppError(404, "ROADMAP_ITEM_NOT_FOUND", "Roadmap item not found.")

    item.completed_at = utc_now() if payload.completed else None
    db.commit()
    db.refresh(item)
    cache_service.delete(cache_service.dashboard_key(current_user.id))

    return RoadmapItemResponse(
        id=item.id,
        analysis_id=item.analysis_id,
        skill_name=item.skill.canonical_name if item.skill else None,
        title=item.title,
        description=item.description,
        category=item.category,
        priority=item.priority,
        sequence=item.sequence,
        estimated_effort=item.estimated_effort,
        resource_url=item.resource_url,
        completed=item.completed_at is not None,
        completed_at=item.completed_at,
    )
