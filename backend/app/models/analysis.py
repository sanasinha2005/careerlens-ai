from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.types import Base, PKType
from app.utils.time import utc_now

if TYPE_CHECKING:
    from app.models.job import Job
    from app.models.resume import Resume
    from app.models.skill import Skill
    from app.models.user import User


class Analysis(Base):
    __tablename__ = "analyses"
    __table_args__ = (
        Index("ix_analyses_user_status", "user_id", "status"),
        Index("ix_analyses_user_created", "user_id", "created_at"),
        Index("ix_analyses_fingerprint", "user_id", "input_fingerprint"),
    )

    id: Mapped[int] = mapped_column(PKType, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        PKType, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    resume_id: Mapped[int] = mapped_column(
        PKType, ForeignKey("resumes.id", ondelete="CASCADE"), index=True, nullable=False
    )
    job_id: Mapped[int] = mapped_column(
        PKType, ForeignKey("jobs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="queued")
    semantic_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    skill_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    keyword_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    overall_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    engine_version: Mapped[str] = mapped_column(String(32), nullable=False, default="1.0")
    method: Mapped[str | None] = mapped_column(String(64), nullable=True)
    weights_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    input_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    dispatch_mode: Mapped[str | None] = mapped_column(String(24), nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    warnings_json: Mapped[list | None] = mapped_column(JSON, nullable=True)
    resume_suggestions_json: Mapped[list | None] = mapped_column(JSON, nullable=True)
    interview_questions_json: Mapped[list | None] = mapped_column(JSON, nullable=True)
    summary_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    user: Mapped["User"] = relationship(back_populates="analyses")
    resume: Mapped["Resume"] = relationship(back_populates="analyses")
    job: Mapped["Job"] = relationship(back_populates="analyses")
    skills: Mapped[list["AnalysisSkill"]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan"
    )
    roadmap_items: Mapped[list["RoadmapItem"]] = relationship(
        back_populates="analysis",
        cascade="all, delete-orphan",
        order_by="RoadmapItem.sequence",
    )


class AnalysisSkill(Base):
    __tablename__ = "analysis_skills"
    __table_args__ = (
        UniqueConstraint("analysis_id", "skill_id", name="uq_analysis_skills_pair"),
        Index("ix_analysis_skills_match_importance", "analysis_id", "match_status", "importance"),
    )

    id: Mapped[int] = mapped_column(PKType, primary_key=True, autoincrement=True)
    analysis_id: Mapped[int] = mapped_column(
        PKType, ForeignKey("analyses.id", ondelete="CASCADE"), index=True, nullable=False
    )
    skill_id: Mapped[int] = mapped_column(
        PKType, ForeignKey("skills.id", ondelete="CASCADE"), index=True, nullable=False
    )
    match_status: Mapped[str] = mapped_column(String(24), nullable=False)  # matched | missing
    importance: Mapped[str] = mapped_column(String(24), nullable=False, default="unknown")  # required | preferred | unknown
    resume_evidence: Mapped[str | None] = mapped_column(String(500), nullable=True)
    job_evidence: Mapped[str | None] = mapped_column(String(500), nullable=True)

    analysis: Mapped[Analysis] = relationship(back_populates="skills")
    skill: Mapped["Skill"] = relationship()


class RoadmapItem(Base):
    __tablename__ = "roadmap_items"
    __table_args__ = (Index("ix_roadmap_analysis_seq", "analysis_id", "sequence"),)

    id: Mapped[int] = mapped_column(PKType, primary_key=True, autoincrement=True)
    analysis_id: Mapped[int] = mapped_column(
        PKType, ForeignKey("analyses.id", ondelete="CASCADE"), index=True, nullable=False
    )
    skill_id: Mapped[int | None] = mapped_column(
        PKType, ForeignKey("skills.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(60), nullable=False, default="learning")
    priority: Mapped[str] = mapped_column(String(24), nullable=False, default="high")
    sequence: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    estimated_effort: Mapped[str] = mapped_column(String(60), nullable=False, default="2-4 hours")
    resource_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    analysis: Mapped[Analysis] = relationship(back_populates="roadmap_items")
    skill: Mapped["Skill | None"] = relationship()
