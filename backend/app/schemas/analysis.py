from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class AnalysisCreateRequest(BaseModel):
    resume_id: int
    job_id: int
    force_rerun: bool = False


class AnalysisScores(BaseModel):
    overall: float | None = None
    semantic: float | None = None
    skills: float | None = None
    keywords: float | None = None


class AnalysisSkillEntry(BaseModel):
    name: str
    category: str
    importance: str
    resume_evidence: str | None = None
    job_evidence: str | None = None


class ResumeSuggestionItem(BaseModel):
    type: str
    title: str
    description: str
    related_skills: list[str] = Field(default_factory=list)


class InterviewQuestionItem(BaseModel):
    skill: str
    type: str
    question: str


class AnalysisAcceptedResponse(BaseModel):
    id: int
    status: str
    status_url: str
    reused: bool = False
    dispatch_mode: str | None = None


class AnalysisListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    resume_id: int
    resume_label: str
    job_id: int
    job_title: str
    job_company: str
    status: str
    overall_score: float | None = None
    skill_score: float | None = None
    keyword_score: float | None = None
    semantic_score: float | None = None
    method: str | None = None
    engine_version: str
    error_code: str | None = None
    error_message: str | None = None
    created_at: datetime
    finished_at: datetime | None = None


class AnalysisDetailResponse(BaseModel):
    id: int
    resume_id: int
    resume_label: str
    job_id: int
    job_title: str
    job_company: str
    status: str
    method: str | None = None
    engine_version: str
    weights_used: dict[str, float] | None = None
    dispatch_mode: str | None = None
    scores: AnalysisScores
    matched_skills: list[AnalysisSkillEntry] = Field(default_factory=list)
    missing_skills: list[AnalysisSkillEntry] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    summary_text: str | None = None
    resume_suggestions: list[ResumeSuggestionItem] = Field(default_factory=list)
    interview_questions: list[InterviewQuestionItem] = Field(default_factory=list)
    roadmap_total: int = 0
    roadmap_completed: int = 0
    disclaimer: str
    error_code: str | None = None
    error_message: str | None = None
    started_at: datetime | None = None
    finished_at: datetime | None = None
    created_at: datetime


class RoadmapItemResponse(BaseModel):
    id: int
    analysis_id: int
    skill_name: str | None = None
    title: str
    description: str
    category: str
    priority: str
    sequence: int
    estimated_effort: str
    resource_url: str | None = None
    completed: bool
    completed_at: datetime | None = None


class RoadmapResponse(BaseModel):
    analysis_id: int
    job_title: str
    job_company: str
    total: int
    completed: int
    progress_percent: float
    items: list[RoadmapItemResponse] = Field(default_factory=list)


class RoadmapItemUpdateRequest(BaseModel):
    completed: bool
