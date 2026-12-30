from __future__ import annotations

from dataclasses import dataclass

from app.services.matching import MatchResult
from app.services.skill_extractor import get_taxonomy_map


@dataclass
class GeneratedRoadmapItem:
    skill_name: str | None
    title: str
    description: str
    category: str
    priority: str  # "high" | "medium" | "low"
    sequence: int
    estimated_effort: str
    resource_url: str | None


@dataclass
class RecommendationBundle:
    resume_suggestions: list[dict]
    interview_questions: list[dict]
    roadmap_items: list[GeneratedRoadmapItem]


def generate_recommendations(
    match_result: MatchResult,
    *,
    job_title: str,
    company: str,
) -> RecommendationBundle:
    """Produce truthful, rule/retrieval-based recommendations strictly grounded in analysis evidence."""
    taxonomy = get_taxonomy_map()

    missing_required = [
        c for c in match_result.skill_comparisons if c.match_status == "missing" and c.importance == "required"
    ]
    missing_preferred = [
        c for c in match_result.skill_comparisons if c.match_status == "missing" and c.importance == "preferred"
    ]
    missing_unknown = [
        c for c in match_result.skill_comparisons if c.match_status == "missing" and c.importance == "unknown"
    ]
    matched = [c for c in match_result.skill_comparisons if c.match_status == "matched"]

    # 1. Truthful resume suggestions (never encourage inventing experience!)
    suggestions: list[dict] = []
    if matched:
        top_matched = ", ".join(c.canonical_name for c in matched[:4])
        suggestions.append(
            {
                "type": "highlight_strength",
                "title": "Lead with your strongest evidenced matches",
                "description": (
                    f"Your resume already contains evidence for {top_matched}. Make sure these appear prominently "
                    f"in your summary or top project bullets for the {job_title} role at {company}, with measurable outcomes you actually achieved."
                ),
                "related_skills": [c.canonical_name for c in matched[:4]],
            }
        )

    for skill in missing_required[:4]:
        suggestions.append(
            {
                "type": "evidence_gap",
                "title": f"Clarify or build truthful evidence for {skill.canonical_name}",
                "description": (
                    f"{skill.canonical_name} was flagged as required in the job description, but was not detected in your resume text. "
                    f"If you have used it before, describe the real project or coursework where you applied it. "
                    f"If it is new to you, do not claim it—complete a focused practice project first."
                ),
                "related_skills": [skill.canonical_name],
            }
        )

    if match_result.keyword_score < 35:
        suggestions.append(
            {
                "type": "clarity",
                "title": "Mirror role terminology truthfully",
                "description": (
                    "Overall keyword overlap is relatively low. Review the job description phrasing and use matching "
                    "standard terminology where it accurately describes work you have already done (for example, spelling out acronyms alongside abbreviations)."
                ),
                "related_skills": [],
            }
        )

    suggestions.append(
        {
            "type": "integrity_note",
            "title": "Keep claims grounded and verifiable",
            "description": (
                "Only add skills, tools, or metrics you can defend in a technical interview. "
                "Quantify real impact (latency, users, test coverage, delivery time) rather than listing buzzwords."
            ),
            "related_skills": [],
        }
    )

    # 2. Prioritized learning roadmap
    roadmap: list[GeneratedRoadmapItem] = []
    seq = 1

    ordered_missing = (
        [(s, "high") for s in missing_required[:8]]
        + [(s, "medium") for s in missing_preferred[:5]]
        + [(s, "medium") for s in missing_unknown[:4]]
    )

    for comp, priority in ordered_missing:
        meta = taxonomy.get(comp.canonical_name)
        tip = (
            meta.learn_tip
            if meta and meta.learn_tip
            else f"Review the fundamentals of {comp.canonical_name} and apply it in a small, verifiable portfolio task."
        )
        roadmap.append(
            GeneratedRoadmapItem(
                skill_name=comp.canonical_name,
                title=f"Build practical fluency in {comp.canonical_name}",
                description=tip,
                category="skill_gap",
                priority=priority,
                sequence=seq,
                estimated_effort=meta.effort if meta else "3-5 hours",
                resource_url=meta.resource_url if meta else None,
            )
        )
        seq += 1

    # Always include resume tailoring + mock interview preparation steps
    roadmap.append(
        GeneratedRoadmapItem(
            skill_name=None,
            title=f"Tailor resume bullets for {job_title}",
            description=(
                f"Review your matched skills and update 2–4 project bullets to clearly state the problem, tools used, "
                f"and real outcome relevant to {company}."
            ),
            category="resume_polish",
            priority="high" if missing_required else "medium",
            sequence=seq,
            estimated_effort="1-2 hours",
            resource_url=None,
        )
    )
    seq += 1

    roadmap.append(
        GeneratedRoadmapItem(
            skill_name=None,
            title=f"Run a timed mock interview for {company}",
            description=(
                "Practice answering the technical and project-walkthrough questions from this analysis out loud. "
                "Time each answer to 2–3 minutes and note follow-up concepts to revisit."
            ),
            category="interview_prep",
            priority="medium",
            sequence=seq,
            estimated_effort="1-2 hours",
            resource_url=None,
        )
    )

    # 3. Role- and skill-specific interview questions (rule/retrieval-based)
    interview_questions: list[dict] = []
    seen_q: set[str] = set()

    def _add_question(skill_name: str, q_type: str, question: str) -> None:
        if question in seen_q:
            return
        seen_q.add(question)
        interview_questions.append(
            {
                "skill": skill_name,
                "type": q_type,
                "question": question,
            }
        )

    for comp in missing_required[:4] + matched[:4]:
        meta = taxonomy.get(comp.canonical_name)
        if not meta:
            continue
        q_type = "gap_concept" if comp.match_status == "missing" else "core_technical"
        for q in meta.questions[:2]:
            _add_question(comp.canonical_name, q_type, q)

    _add_question(
        "Projects",
        "project_deep_dive",
        f"Walk through a real project from your resume that best prepares you for {job_title} at {company}. What trade-offs did you make?",
    )
    _add_question(
        "Behavioral",
        "behavioral",
        "Describe a challenging bug or technical setback you encountered recently. How did you diagnose it and what would you do differently next time?",
    )

    return RecommendationBundle(
        resume_suggestions=suggestions,
        interview_questions=interview_questions[:14],
        roadmap_items=roadmap,
    )
