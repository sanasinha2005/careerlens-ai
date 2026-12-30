from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ApplicationStatus = Literal["saved", "applied", "interview", "offer", "rejected", "withdrawn"]


class ApplicationCreateRequest(BaseModel):
    job_id: int
    status: ApplicationStatus = "saved"
    applied_at: datetime | None = None
    next_interview_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=10_000)


class ApplicationUpdateRequest(BaseModel):
    status: ApplicationStatus | None = None
    applied_at: datetime | None = None
    next_interview_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=10_000)
    event_note: str | None = Field(default=None, max_length=500)


class ApplicationEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    previous_status: str | None
    new_status: str
    occurred_at: datetime
    note: str | None


class ApplicationResponse(BaseModel):
    id: int
    job_id: int
    job_title: str
    job_company: str
    job_location: str | None = None
    job_deadline: date | None = None
    latest_score: float | None = None
    latest_analysis_id: int | None = None
    status: ApplicationStatus
    applied_at: datetime | None = None
    next_interview_at: datetime | None = None
    notes: str | None = None
    events: list[ApplicationEventResponse] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class StatusCountItem(BaseModel):
    status: str
    count: int


class SkillGapStat(BaseModel):
    skill: str
    missing_count: int
    category: str


class MethodAverageStat(BaseModel):
    method: str
    engine_version: str
    average_score: float
    count: int


class RecentAnalysisSummary(BaseModel):
    id: int
    job_title: str
    job_company: str
    resume_label: str
    status: str
    overall_score: float | None = None
    method: str | None = None
    created_at: datetime


class UpcomingEventItem(BaseModel):
    kind: Literal["interview", "deadline"]
    job_id: int
    application_id: int | None = None
    title: str
    company: str
    date: datetime


class DashboardSummaryResponse(BaseModel):
    total_resumes: int
    total_jobs: int
    total_applications: int
    total_analyses: int
    succeeded_analyses: int
    average_alignment_by_method: list[MethodAverageStat] = Field(default_factory=list)
    application_status_counts: list[StatusCountItem] = Field(default_factory=list)
    top_missing_skills: list[SkillGapStat] = Field(default_factory=list)
    recent_analyses: list[RecentAnalysisSummary] = Field(default_factory=list)
    upcoming_events: list[UpcomingEventItem] = Field(default_factory=list)
    roadmap_tasks_total: int = 0
    roadmap_tasks_completed: int = 0
