from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ResumeSkillItem(BaseModel):
    name: str
    category: str
    evidence: str


class ResumeTextCreateRequest(BaseModel):
    label: str = Field(min_length=2, max_length=120)
    text: str = Field(min_length=25, max_length=200_000)


class ResumeSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    label: str | None
    original_filename: str
    mime_type: str
    byte_size: int
    page_count: int
    parse_status: str
    parse_error_code: str | None
    parse_error_message: str | None
    skill_count: int = 0
    has_file: bool = False
    created_at: datetime
    updated_at: datetime


class ResumeDetailResponse(ResumeSummaryResponse):
    extracted_text: str | None = None
    extracted_skills: list[ResumeSkillItem] = Field(default_factory=list)
