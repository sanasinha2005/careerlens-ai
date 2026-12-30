from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ExtractedJobSkill(BaseModel):
    name: str
    category: str
    importance: str
    evidence: str


class GroupedJobSkills(BaseModel):
    required: list[ExtractedJobSkill] = Field(default_factory=list)
    preferred: list[ExtractedJobSkill] = Field(default_factory=list)
    unknown: list[ExtractedJobSkill] = Field(default_factory=list)


class JobCreateRequest(BaseModel):
    company: str = Field(min_length=1, max_length=180)
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=20, max_length=100_000)
    location: str | None = Field(default=None, max_length=160)
    work_mode: Literal["remote", "hybrid", "onsite"] | None = None
    source_url: str | None = Field(default=None, max_length=500)
    deadline: date | None = None

    @field_validator("source_url")
    @classmethod
    def validate_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        cleaned = value.strip()
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("Source URL must begin with http:// or https://")
        return cleaned


class JobUpdateRequest(BaseModel):
    company: str | None = Field(default=None, min_length=1, max_length=180)
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, min_length=20, max_length=100_000)
    location: str | None = Field(default=None, max_length=160)
    work_mode: Literal["remote", "hybrid", "onsite"] | None = None
    source_url: str | None = Field(default=None, max_length=500)
    deadline: date | None = None

    @field_validator("source_url")
    @classmethod
    def validate_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not value.strip():
            return ""
        cleaned = value.strip()
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("Source URL must begin with http:// or https://")
        return cleaned


class JobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company: str
    title: str
    description: str
    location: str | None
    work_mode: str | None
    source_url: str | None
    deadline: date | None
    extracted_skills: GroupedJobSkills = Field(default_factory=GroupedJobSkills)
    created_at: datetime
    updated_at: datetime
