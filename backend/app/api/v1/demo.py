from __future__ import annotations

import hashlib
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.cache import cache_service
from app.core.config import settings
from app.core.errors import AppError
from app.db.session import get_db
from app.models.analysis import Analysis
from app.models.application import Application, ApplicationEvent
from app.models.job import Job
from app.models.resume import Resume
from app.models.user import User
from app.services.analysis_runner import execute_analysis
from app.services.matching import compute_input_fingerprint
from app.services.skill_extractor import extract_skills, serialize_resume_skills, summarize_job_skills
from app.utils.time import utc_now

router = APIRouter(prefix="/demo", tags=["Demo"])

_SYNTHETIC_RESUME_TEXT = """Alex Rivera (Fictional Sample Candidate)
Backend & Full-Stack Software Engineer

Summary
Software engineer with 2 years of experience building REST APIs and responsive web dashboards using Python, FastAPI, React, TypeScript, and SQL. Passionate about clean architecture, automated testing, and reliable deployments.

Technical Skills
Languages: Python, TypeScript, JavaScript, SQL
Backend: FastAPI, Pydantic, REST API, SQLAlchemy, Alembic
Frontend: React, Tailwind CSS, Vite, HTML, CSS
Databases: MySQL, SQLite
Tools & Testing: Git, pytest, CI/CD, Linux

Projects
TaskFlow API & Dashboard
- Built a modular FastAPI REST API backed by MySQL and SQLAlchemy with JWT authentication and Argon2id password hashing.
- Created a responsive React + TypeScript frontend with Tailwind CSS and interactive Recharts dashboards.
- Added automated unit and integration tests using pytest in GitHub Actions CI.

Notes Analyzer CLI
- Developed a Python NLP script using scikit-learn TF-IDF cosine similarity to group and search project documentation notes.
"""

_SYNTHETIC_JOBS = [
    {
        "company": "Northstar Cloud Systems (Sample)",
        "title": "Junior Full-Stack Engineer",
        "location": "Remote",
        "work_mode": "remote",
        "days_until_deadline": 14,
        "status": "interview",
        "description": """About the Role
Join our platform engineering team to build internal developer tools and customer analytics dashboards.

Required Qualifications:
- Strong experience with Python and FastAPI for building REST API services.
- Proficiency in React, TypeScript, and Tailwind CSS for responsive web interfaces.
- Solid understanding of SQL and relational databases such as MySQL or PostgreSQL.
- Hands-on experience with Docker and Docker Compose for local development and deployment.
- Experience writing automated tests with pytest.

Preferred Qualifications:
- Familiarity with RabbitMQ and Celery for asynchronous background jobs.
- Exposure to Redis caching and rate limiting.
- Basic knowledge of AWS EC2 and Nginx reverse proxies.
""",
    },
    {
        "company": "MetricPulse Analytics (Sample)",
        "title": "Python Backend & NLP Engineer",
        "location": "Hybrid",
        "work_mode": "hybrid",
        "days_until_deadline": 21,
        "status": "applied",
        "description": """About the Role
Help design our text processing pipeline and scalable backend APIs powering reporting insights.

Requirements:
- Proficiency in Python, FastAPI, SQLAlchemy, and Pydantic.
- Experience with NLP techniques including TF-IDF and scikit-learn pipelines.
- Strong SQL fundamentals (MySQL or PostgreSQL) and schema migrations using Alembic.
- Must have experience with Celery, RabbitMQ, and Docker containers.
- Experience with Git and CI/CD workflows.

Nice to Have:
- Familiarity with Sentence Transformers or vector embeddings on CPU.
- Experience deploying web applications on Linux servers with Nginx and AWS.
""",
    },
]


@router.post("/seed", status_code=201)
def seed_synthetic_sample_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create clearly labeled fictional sample records for the current user only."""
    if not settings.ALLOW_DEMO_SEED:
        raise AppError(403, "DEMO_SEED_DISABLED", "Sample data seeding is disabled in this environment.")

    existing_resume = db.scalar(
        select(Resume).where(
            Resume.user_id == current_user.id,
            Resume.label == "Fictional Sample Resume v1",
        )
    )
    if existing_resume is not None:
        return {
            "status": "already_seeded",
            "message": "Fictional sample data is already loaded for your account.",
        }

    encoded = _SYNTHETIC_RESUME_TEXT.encode("utf-8")
    r_skills = extract_skills(_SYNTHETIC_RESUME_TEXT, is_job_description=False)
    resume = Resume(
        user_id=current_user.id,
        label="Fictional Sample Resume v1",
        original_filename="fictional_sample_resume.txt",
        storage_key=f"text:demo-{uuid.uuid4().hex}",
        mime_type="text/plain",
        byte_size=len(encoded),
        sha256=hashlib.sha256(encoded).hexdigest(),
        page_count=1,
        extracted_text=_SYNTHETIC_RESUME_TEXT,
        extracted_skills_json=serialize_resume_skills(r_skills),
        parse_status="ready",
    )
    db.add(resume)
    db.flush()

    created_analyses = 0
    for spec in _SYNTHETIC_JOBS:
        j_skills = extract_skills(spec["description"], is_job_description=True)
        job = Job(
            user_id=current_user.id,
            company=spec["company"],
            title=spec["title"],
            description=spec["description"].strip(),
            location=spec["location"],
            work_mode=spec["work_mode"],
            deadline=(utc_now() + timedelta(days=spec["days_until_deadline"])).date(),
            extracted_skills_json=summarize_job_skills(j_skills),
        )
        db.add(job)
        db.flush()

        app_status = spec["status"]
        app_row = Application(
            user_id=current_user.id,
            job_id=job.id,
            status=app_status,
            applied_at=utc_now() - timedelta(days=3),
            next_interview_at=(utc_now() + timedelta(days=4)) if app_status == "interview" else None,
            notes="Fictional sample entry for exploring CareerLens AI features.",
        )
        db.add(app_row)
        db.flush()
        db.add(
            ApplicationEvent(
                application_id=app_row.id,
                previous_status=None,
                new_status=app_status,
                note="Loaded from fictional sample dataset",
            )
        )

        analysis = Analysis(
            user_id=current_user.id,
            resume_id=resume.id,
            job_id=job.id,
            status="queued",
            dispatch_mode="sync",
            input_fingerprint=compute_input_fingerprint(resume.extracted_text or "", job.description),
        )
        db.add(analysis)
        db.commit()
        execute_analysis(db, analysis.id)
        created_analyses += 1

    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return {
        "status": "seeded",
        "message": f"Loaded 1 fictional sample resume, {len(_SYNTHETIC_JOBS)} sample jobs, and {created_analyses} analyses.",
    }
