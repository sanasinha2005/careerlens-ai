from __future__ import annotations

from datetime import datetime, time

from fastapi import APIRouter, Depends
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.cache import cache_service
from app.db.session import get_db
from app.models.analysis import Analysis, AnalysisSkill, RoadmapItem
from app.models.application import Application
from app.models.job import Job
from app.models.resume import Resume
from app.models.skill import Skill
from app.models.user import User
from app.schemas.application import (
    DashboardSummaryResponse,
    MethodAverageStat,
    RecentAnalysisSummary,
    SkillGapStat,
    StatusCountItem,
    UpcomingEventItem,
)
from app.utils.time import utc_now

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

_ALL_STATUSES = ["saved", "applied", "interview", "offer", "rejected", "withdrawn"]


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cache_key = cache_service.dashboard_key(current_user.id)
    cached = cache_service.get_json(cache_key)
    if cached is not None:
        return DashboardSummaryResponse.model_validate(cached)

    uid = current_user.id
    total_resumes = db.scalar(select(func.count(Resume.id)).where(Resume.user_id == uid)) or 0
    total_jobs = db.scalar(select(func.count(Job.id)).where(Job.user_id == uid)) or 0
    total_applications = db.scalar(select(func.count(Application.id)).where(Application.user_id == uid)) or 0
    total_analyses = db.scalar(select(func.count(Analysis.id)).where(Analysis.user_id == uid)) or 0
    succeeded_analyses = (
        db.scalar(
            select(func.count(Analysis.id)).where(
                Analysis.user_id == uid,
                Analysis.status == "succeeded",
            )
        )
        or 0
    )

    # Average alignment grouped by method + engine_version (only succeeded analyses)
    avg_rows = db.execute(
        select(
            Analysis.method,
            Analysis.engine_version,
            func.avg(Analysis.overall_score),
            func.count(Analysis.id),
        )
        .where(
            Analysis.user_id == uid,
            Analysis.status == "succeeded",
            Analysis.overall_score.is_not(None),
        )
        .group_by(Analysis.method, Analysis.engine_version)
    ).all()
    avg_by_method = [
        MethodAverageStat(
            method=method or "baseline-tfidf-v1",
            engine_version=version,
            average_score=round(float(avg_score), 1),
            count=int(cnt),
        )
        for method, version, avg_score, cnt in avg_rows
    ]

    # Current application status counts
    status_rows = db.execute(
        select(Application.status, func.count(Application.id))
        .where(Application.user_id == uid)
        .group_by(Application.status)
    ).all()
    status_map = {status: int(cnt) for status, cnt in status_rows}
    status_counts = [
        StatusCountItem(status=s, count=status_map.get(s, 0)) for s in _ALL_STATUSES
    ]

    # Top recurring missing required skills across distinct completed analyses
    gap_rows = db.execute(
        select(
            Skill.canonical_name,
            Skill.category,
            func.count(distinct(AnalysisSkill.analysis_id)).label("missing_cnt"),
        )
        .join(AnalysisSkill, AnalysisSkill.skill_id == Skill.id)
        .join(Analysis, Analysis.id == AnalysisSkill.analysis_id)
        .where(
            Analysis.user_id == uid,
            Analysis.status == "succeeded",
            AnalysisSkill.match_status == "missing",
            AnalysisSkill.importance == "required",
        )
        .group_by(Skill.id, Skill.canonical_name, Skill.category)
        .order_by(func.count(distinct(AnalysisSkill.analysis_id)).desc(), Skill.canonical_name.asc())
        .limit(8)
    ).all()
    top_missing = [
        SkillGapStat(skill=name, category=cat, missing_count=int(cnt))
        for name, cat, cnt in gap_rows
    ]

    # Recent analyses
    recent_rows = db.scalars(
        select(Analysis)
        .options(joinedload(Analysis.job), joinedload(Analysis.resume))
        .where(Analysis.user_id == uid)
        .order_by(Analysis.created_at.desc(), Analysis.id.desc())
        .limit(6)
    ).all()
    recent_analyses = [
        RecentAnalysisSummary(
            id=a.id,
            job_title=a.job.title if a.job else "",
            job_company=a.job.company if a.job else "",
            resume_label=(a.resume.label or a.resume.original_filename) if a.resume else "",
            status=a.status,
            overall_score=a.overall_score,
            method=a.method,
            created_at=a.created_at,
        )
        for a in recent_rows
    ]

    # Upcoming interviews and job deadlines
    now = utc_now()
    today = now.date()
    upcoming: list[UpcomingEventItem] = []

    interview_rows = db.scalars(
        select(Application)
        .options(joinedload(Application.job))
        .where(
            Application.user_id == uid,
            Application.next_interview_at.is_not(None),
            Application.next_interview_at >= now,
            Application.status.notin_(["rejected", "withdrawn"]),
        )
        .order_by(Application.next_interview_at.asc())
        .limit(5)
    ).all()
    for app_row in interview_rows:
        if app_row.next_interview_at and app_row.job:
            upcoming.append(
                UpcomingEventItem(
                    kind="interview",
                    job_id=app_row.job_id,
                    application_id=app_row.id,
                    title=app_row.job.title,
                    company=app_row.job.company,
                    date=app_row.next_interview_at,
                )
            )

    deadline_rows = db.scalars(
        select(Job)
        .where(Job.user_id == uid, Job.deadline.is_not(None), Job.deadline >= today)
        .order_by(Job.deadline.asc())
        .limit(5)
    ).all()
    for job in deadline_rows:
        if job.deadline:
            upcoming.append(
                UpcomingEventItem(
                    kind="deadline",
                    job_id=job.id,
                    title=job.title,
                    company=job.company,
                    date=datetime.combine(job.deadline, time(23, 59)),
                )
            )
    upcoming.sort(key=lambda e: e.date)

    # Roadmap completion progress across user's analyses
    roadmap_total = (
        db.scalar(
            select(func.count(RoadmapItem.id))
            .join(Analysis, Analysis.id == RoadmapItem.analysis_id)
            .where(Analysis.user_id == uid)
        )
        or 0
    )
    roadmap_completed = (
        db.scalar(
            select(func.count(RoadmapItem.id))
            .join(Analysis, Analysis.id == RoadmapItem.analysis_id)
            .where(Analysis.user_id == uid, RoadmapItem.completed_at.is_not(None))
        )
        or 0
    )

    summary = DashboardSummaryResponse(
        total_resumes=int(total_resumes),
        total_jobs=int(total_jobs),
        total_applications=int(total_applications),
        total_analyses=int(total_analyses),
        succeeded_analyses=int(succeeded_analyses),
        average_alignment_by_method=avg_by_method,
        application_status_counts=status_counts,
        top_missing_skills=top_missing,
        recent_analyses=recent_analyses,
        upcoming_events=upcoming[:6],
        roadmap_tasks_total=int(roadmap_total),
        roadmap_tasks_completed=int(roadmap_completed),
    )
    cache_service.set_json(cache_key, summary.model_dump(mode="json"), ttl_seconds=30)
    return summary
