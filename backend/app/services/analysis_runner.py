from __future__ import annotations

import logging
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.cache import cache_service
from app.models.analysis import Analysis, AnalysisSkill, RoadmapItem
from app.models.job import Job
from app.models.resume import Resume
from app.models.skill import Skill
from app.services.matching import run_match_analysis
from app.services.recommendations import generate_recommendations
from app.services.skill_extractor import get_taxonomy_map
from app.utils.time import utc_now

logger = logging.getLogger(__name__)


def _get_or_create_skill_rows(db: Session, canonical_names: set[str]) -> dict[str, Skill]:
    if not canonical_names:
        return {}
    existing = db.scalars(select(Skill).where(Skill.canonical_name.in_(canonical_names))).all()
    skill_map = {s.canonical_name: s for s in existing}
    taxonomy = get_taxonomy_map()
    missing_names = canonical_names - skill_map.keys()
    for name in sorted(missing_names):
        meta = taxonomy.get(name)
        skill = Skill(
            canonical_name=name,
            category=meta.category if meta else "General",
            aliases_json=list(meta.aliases) if meta else [name.lower()],
        )
        db.add(skill)
        skill_map[name] = skill
    if missing_names:
        db.flush()
    return skill_map


def execute_analysis(db: Session, analysis_id: int) -> Analysis | None:
    """
    Idempotent analysis runner.
    Transitions queued -> running -> succeeded|failed and atomically persists skills & roadmap.
    """
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        logger.warning("Analysis id=%s not found; skipping", analysis_id)
        return None

    # Idempotency: do not recompute already succeeded analyses.
    if analysis.status == "succeeded":
        logger.info("Analysis id=%s already succeeded; skipping duplicate execution", analysis_id)
        return analysis

    analysis.status = "running"
    analysis.started_at = utc_now()
    analysis.error_code = None
    analysis.error_message = None
    db.commit()

    resume = db.get(Resume, analysis.resume_id)
    job = db.get(Job, analysis.job_id)

    if resume is None or job is None:
        analysis.status = "failed"
        analysis.error_code = "INPUT_MISSING"
        analysis.error_message = "The referenced resume or job description no longer exists."
        analysis.finished_at = utc_now()
        db.commit()
        cache_service.delete(cache_service.dashboard_key(analysis.user_id))
        return analysis

    if resume.parse_status != "ready" or not resume.extracted_text:
        analysis.status = "failed"
        analysis.error_code = "RESUME_NOT_READY"
        analysis.error_message = (
            "The selected resume does not contain usable extracted text. "
            "Upload a text-based PDF or add text manually."
        )
        analysis.finished_at = utc_now()
        db.commit()
        cache_service.delete(cache_service.dashboard_key(analysis.user_id))
        return analysis

    try:
        match_result = run_match_analysis(resume.extracted_text, job.description)
        bundle = generate_recommendations(
            match_result,
            job_title=job.title,
            company=job.company,
        )

        # Clear any partial rows from a previous retried attempt before inserting atomically.
        db.execute(delete(AnalysisSkill).where(AnalysisSkill.analysis_id == analysis.id))
        db.execute(delete(RoadmapItem).where(RoadmapItem.analysis_id == analysis.id))

        skill_names = {c.canonical_name for c in match_result.skill_comparisons} | {
            item.skill_name for item in bundle.roadmap_items if item.skill_name
        }
        skill_map = _get_or_create_skill_rows(db, skill_names)

        for comp in match_result.skill_comparisons:
            skill_row = skill_map[comp.canonical_name]
            db.add(
                AnalysisSkill(
                    analysis_id=analysis.id,
                    skill_id=skill_row.id,
                    match_status=comp.match_status,
                    importance=comp.importance,
                    resume_evidence=(comp.resume_evidence or "")[:500] or None,
                    job_evidence=(comp.job_evidence or "")[:500] or None,
                )
            )

        for item in bundle.roadmap_items:
            skill_id = skill_map[item.skill_name].id if item.skill_name and item.skill_name in skill_map else None
            db.add(
                RoadmapItem(
                    analysis_id=analysis.id,
                    skill_id=skill_id,
                    title=item.title[:200],
                    description=item.description,
                    category=item.category,
                    priority=item.priority,
                    sequence=item.sequence,
                    estimated_effort=item.estimated_effort,
                    resource_url=item.resource_url,
                )
            )

        analysis.status = "succeeded"
        analysis.semantic_score = match_result.semantic_score
        analysis.skill_score = match_result.skill_score
        analysis.keyword_score = match_result.keyword_score
        analysis.overall_score = match_result.overall_score
        analysis.engine_version = match_result.engine_version
        analysis.method = match_result.method
        analysis.weights_json = match_result.weights_used
        analysis.warnings_json = match_result.warnings
        analysis.resume_suggestions_json = bundle.resume_suggestions
        analysis.interview_questions_json = bundle.interview_questions
        analysis.summary_text = match_result.summary_text
        analysis.error_code = None
        analysis.error_message = None
        analysis.finished_at = utc_now()

        db.commit()
        db.refresh(analysis)
        cache_service.delete(cache_service.dashboard_key(analysis.user_id))
        return analysis

    except ValueError as exc:
        db.rollback()
        analysis = db.get(Analysis, analysis_id)
        if analysis:
            analysis.status = "failed"
            analysis.error_code = "INVALID_INPUT"
            analysis.error_message = str(exc)[:500]
            analysis.finished_at = utc_now()
            db.commit()
            cache_service.delete(cache_service.dashboard_key(analysis.user_id))
        return analysis
    except Exception:
        db.rollback()
        logger.exception("Analysis execution failed for analysis_id=%s", analysis_id)
        analysis = db.get(Analysis, analysis_id)
        if analysis:
            analysis.status = "failed"
            analysis.error_code = "PROCESSING_ERROR"
            analysis.error_message = "Analysis failed unexpectedly. Please retry."
            analysis.finished_at = utc_now()
            db.commit()
            cache_service.delete(cache_service.dashboard_key(analysis.user_id))
        raise
