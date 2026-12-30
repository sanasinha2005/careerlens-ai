from __future__ import annotations

import pytest

from app.services.matching import compute_weighted_overall, run_match_analysis
from app.services.recommendations import generate_recommendations
from app.services.skill_extractor import extract_skills


def test_skill_boundary_java_vs_javascript():
    text = "Experience with JavaScript, TypeScript, and React. Built Node.js REST APIs and CI/CD pipelines."
    names = {s.canonical_name for s in extract_skills(text)}
    assert "JavaScript" in names
    assert "Java" not in names
    assert "Node.js" in names
    assert "CI/CD" in names


def test_skill_special_symbols_preserved():
    text = "Proficient in C++, C#, .NET, ASP.NET Core, Go, and SQL databases."
    names = {s.canonical_name for s in extract_skills(text)}
    assert {"C++", "C#", ".NET", "Go", "SQL"}.issubset(names)


def test_go_verb_does_not_false_positive():
    text = "We go to standup every day and go into detail during architecture reviews."
    names = {s.canonical_name for s in extract_skills(text)}
    assert "Go" not in names


def test_weighted_scoring_formula_matches_spec():
    # Spec example: semantic=80, skills=70, keyword=80 => 76.5
    overall, weights = compute_weighted_overall(
        semantic_score=80.0,
        skill_score=70.0,
        keyword_score=80.0,
    )
    assert round(overall, 1) == 76.5
    assert weights == {"semantic": 0.5, "keywords": 0.15, "skills": 0.35}

    # Baseline mode without embeddings: 70% skills + 30% keywords
    base_overall, base_weights = compute_weighted_overall(
        semantic_score=None,
        skill_score=80.0,
        keyword_score=40.0,
    )
    assert round(base_overall, 1) == 68.0
    assert base_weights == {"skills": 0.7, "keywords": 0.3}

    # Missing required skills renormalizes cleanly
    no_skill_overall, no_skill_weights = compute_weighted_overall(
        semantic_score=None,
        skill_score=None,
        keyword_score=55.0,
    )
    assert round(no_skill_overall, 1) == 55.0
    assert no_skill_weights == {"keywords": 1.0}


def test_match_analysis_and_recommendations_end_to_end():
    resume = (
        "Backend Engineer experienced in Python, FastAPI, SQL, MySQL, SQLAlchemy, "
        "REST API design, pytest, and Git workflows."
    )
    job = """
    Required Qualifications:
    - Strong experience with Python and FastAPI.
    - Solid SQL and MySQL database design.
    - Hands-on experience with Docker and RabbitMQ.
    Preferred Qualifications:
    - Familiarity with Redis caching.
    """
    result = run_match_analysis(resume, job)
    assert 0 <= result.overall_score <= 100
    assert result.method == "baseline-tfidf-v1"
    assert result.semantic_score is None
    assert result.skill_score is not None

    matched = {c.canonical_name for c in result.skill_comparisons if c.match_status == "matched"}
    missing_req = {
        c.canonical_name
        for c in result.skill_comparisons
        if c.match_status == "missing" and c.importance == "required"
    }
    assert {"Python", "FastAPI", "SQL", "MySQL"}.issubset(matched)
    assert {"Docker", "RabbitMQ"}.issubset(missing_req)

    bundle = generate_recommendations(result, job_title="Backend Engineer", company="Acme")
    assert len(bundle.roadmap_items) >= 3
    assert any("Docker" in item.title for item in bundle.roadmap_items)
    assert len(bundle.resume_suggestions) >= 2
    assert len(bundle.interview_questions) >= 2


def test_blank_input_raises_validation_error():
    with pytest.raises(ValueError):
        run_match_analysis("short", "also short")
