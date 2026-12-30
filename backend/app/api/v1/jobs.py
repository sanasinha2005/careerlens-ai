from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.cache import cache_service
from app.core.errors import AppError
from app.db.session import get_db
from app.models.job import Job
from app.models.user import User
from app.schemas.job import GroupedJobSkills, JobCreateRequest, JobResponse, JobUpdateRequest
from app.services.skill_extractor import extract_skills, summarize_job_skills

router = APIRouter(prefix="/jobs", tags=["Jobs"])


def _to_response(job: Job) -> JobResponse:
    grouped_raw = job.extracted_skills_json or {"required": [], "preferred": [], "unknown": []}
    return JobResponse(
        id=job.id,
        company=job.company,
        title=job.title,
        description=job.description,
        location=job.location,
        work_mode=job.work_mode,
        source_url=job.source_url,
        deadline=job.deadline,
        extracted_skills=GroupedJobSkills(**grouped_raw),
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


def _get_owned_job(db: Session, user_id: int, job_id: int) -> Job:
    job = db.scalar(select(Job).where(Job.id == job_id, Job.user_id == user_id))
    if job is None:
        raise AppError(404, "JOB_NOT_FOUND", "Job description not found.")
    return job


@router.post("", response_model=JobResponse, status_code=201)
def create_job(
    payload: JobCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    skills = extract_skills(payload.description, is_job_description=True)
    job = Job(
        user_id=current_user.id,
        company=payload.company.strip(),
        title=payload.title.strip(),
        description=payload.description.strip(),
        location=(payload.location.strip() if payload.location else None) or None,
        work_mode=payload.work_mode,
        source_url=payload.source_url,
        deadline=payload.deadline,
        extracted_skills_json=summarize_job_skills(skills),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return _to_response(job)


@router.get("", response_model=list[JobResponse])
def list_jobs(
    q: str | None = Query(default=None, max_length=120),
    work_mode: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Job).where(Job.user_id == current_user.id)
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Job.title.ilike(like),
                Job.company.ilike(like),
                Job.location.ilike(like),
            )
        )
    if work_mode and work_mode in {"remote", "hybrid", "onsite"}:
        stmt = stmt.where(Job.work_mode == work_mode)
    rows = db.scalars(
        stmt.order_by(Job.created_at.desc(), Job.id.desc()).offset(skip).limit(limit)
    ).all()
    return [_to_response(j) for j in rows]


@router.get("/{job_id}", response_model=JobResponse)
def get_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _to_response(_get_owned_job(db, current_user.id, job_id))


@router.patch("/{job_id}", response_model=JobResponse)
def update_job(
    job_id: int,
    payload: JobUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = _get_owned_job(db, current_user.id, job_id)
    if payload.company is not None:
        job.company = payload.company.strip()
    if payload.title is not None:
        job.title = payload.title.strip()
    if payload.location is not None:
        job.location = payload.location.strip() or None
    if payload.work_mode is not None:
        job.work_mode = payload.work_mode
    if payload.source_url is not None:
        job.source_url = payload.source_url or None
    if "deadline" in payload.model_fields_set:
        job.deadline = payload.deadline
    if payload.description is not None:
        job.description = payload.description.strip()
        skills = extract_skills(job.description, is_job_description=True)
        job.extracted_skills_json = summarize_job_skills(skills)

    db.commit()
    db.refresh(job)
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return _to_response(job)


@router.delete("/{job_id}")
def delete_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = _get_owned_job(db, current_user.id, job_id)
    db.delete(job)
    db.commit()
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return {"status": "deleted", "id": job_id}
