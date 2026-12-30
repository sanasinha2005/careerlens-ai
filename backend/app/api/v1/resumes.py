from __future__ import annotations

import hashlib
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.cache import cache_service
from app.core.config import settings
from app.core.errors import AppError
from app.db.session import get_db
from app.models.resume import Resume
from app.models.user import User
from app.schemas.resume import (
    ResumeDetailResponse,
    ResumeSkillItem,
    ResumeSummaryResponse,
    ResumeTextCreateRequest,
)
from app.services.resume_parser import (
    extract_text_from_pdf,
    normalize_pasted_text,
    validate_pdf_bytes,
)
from app.services.skill_extractor import extract_skills, serialize_resume_skills
from app.services.storage import sanitize_display_filename, storage_service

router = APIRouter(prefix="/resumes", tags=["Resumes"])


def _to_summary(resume: Resume) -> ResumeSummaryResponse:
    skills = resume.extracted_skills_json or []
    return ResumeSummaryResponse(
        id=resume.id,
        label=resume.label,
        original_filename=resume.original_filename,
        mime_type=resume.mime_type,
        byte_size=resume.byte_size,
        page_count=resume.page_count,
        parse_status=resume.parse_status,
        parse_error_code=resume.parse_error_code,
        parse_error_message=resume.parse_error_message,
        skill_count=len(skills),
        has_file=not resume.storage_key.startswith("text:"),
        created_at=resume.created_at,
        updated_at=resume.updated_at,
    )


def _to_detail(resume: Resume) -> ResumeDetailResponse:
    base = _to_summary(resume)
    skills = [ResumeSkillItem(**s) for s in (resume.extracted_skills_json or [])]
    return ResumeDetailResponse(
        **base.model_dump(),
        extracted_text=resume.extracted_text,
        extracted_skills=skills,
    )


def _get_owned_resume(db: Session, user_id: int, resume_id: int) -> Resume:
    resume = db.scalar(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id)
    )
    if resume is None:
        raise AppError(404, "RESUME_NOT_FOUND", "Resume not found.")
    return resume


@router.post("", response_model=ResumeDetailResponse, status_code=201)
async def upload_resume(
    file: UploadFile = File(...),
    label: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    safe_name = sanitize_display_filename(file.filename)
    # Read up to MAX_UPLOAD_BYTES + 1 to fail fast without buffering huge files
    data = await file.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(data) > settings.MAX_UPLOAD_BYTES:
        raise AppError(
            413,
            "FILE_TOO_LARGE",
            f"Resume PDF exceeds the maximum size of {settings.MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    ok, err_code, err_msg = validate_pdf_bytes(data, safe_name, file.content_type)
    if not ok:
        status_code = 415 if err_code in {"UNSUPPORTED_FORMAT", "UNSUPPORTED_MEDIA_TYPE", "INVALID_PDF_SIGNATURE"} else 400
        if err_code == "FILE_TOO_LARGE":
            status_code = 413
        raise AppError(status_code, err_code or "INVALID_FILE", err_msg or "Invalid resume file.")

    parse_result = extract_text_from_pdf(data)
    skills = extract_skills(parse_result.text, is_job_description=False) if parse_result.status == "ready" else []
    storage_key = storage_service.save_bytes(data, ".pdf")
    digest = hashlib.sha256(data).hexdigest()

    resume = Resume(
        user_id=current_user.id,
        label=(label.strip()[:120] if label and label.strip() else safe_name.rsplit(".", 1)[0][:120]),
        original_filename=safe_name,
        storage_key=storage_key,
        mime_type="application/pdf",
        byte_size=len(data),
        sha256=digest,
        page_count=parse_result.page_count,
        extracted_text=parse_result.text or None,
        extracted_skills_json=serialize_resume_skills(skills),
        parse_status=parse_result.status,
        parse_error_code=parse_result.error_code,
        parse_error_message=parse_result.error_message,
    )
    db.add(resume)
    try:
        db.commit()
    except Exception:
        storage_service.delete(storage_key)
        raise
    db.refresh(resume)
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return _to_detail(resume)


@router.post("/text", response_model=ResumeDetailResponse, status_code=201)
def create_resume_from_text(
    payload: ResumeTextCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fallback workflow for scanned/image-only PDFs or quick text resume versions."""
    parse_result = normalize_pasted_text(payload.text)
    if parse_result.status != "ready":
        raise AppError(422, parse_result.error_code or "INVALID_TEXT", parse_result.error_message or "Invalid text.")

    encoded = parse_result.text.encode("utf-8")
    skills = extract_skills(parse_result.text, is_job_description=False)
    safe_label = payload.label.strip()[:120]
    resume = Resume(
        user_id=current_user.id,
        label=safe_label,
        original_filename=f"{sanitize_display_filename(safe_label)}.txt",
        storage_key=f"text:{uuid.uuid4().hex}",
        mime_type="text/plain",
        byte_size=len(encoded),
        sha256=hashlib.sha256(encoded).hexdigest(),
        page_count=1,
        extracted_text=parse_result.text,
        extracted_skills_json=serialize_resume_skills(skills),
        parse_status="ready",
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return _to_detail(resume)


@router.get("", response_model=list[ResumeSummaryResponse])
def list_resumes(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Resume)
        .where(Resume.user_id == current_user.id)
        .order_by(Resume.created_at.desc(), Resume.id.desc())
        .offset(skip)
        .limit(limit)
    ).all()
    return [_to_summary(r) for r in rows]


@router.get("/{resume_id}", response_model=ResumeDetailResponse)
def get_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = _get_owned_resume(db, current_user.id, resume_id)
    return _to_detail(resume)


@router.get("/{resume_id}/download")
def download_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = _get_owned_resume(db, current_user.id, resume_id)
    if resume.storage_key.startswith("text:"):
        raise AppError(404, "NO_BINARY_FILE", "This resume was entered as text and has no PDF file.")
    file_path = storage_service.get_path(resume.storage_key)
    return FileResponse(
        path=str(file_path),
        media_type="application/pdf",
        filename=sanitize_display_filename(resume.original_filename),
    )


@router.delete("/{resume_id}")
def delete_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = _get_owned_resume(db, current_user.id, resume_id)
    storage_key = resume.storage_key
    db.delete(resume)
    db.commit()
    storage_service.delete(storage_key)
    cache_service.delete(cache_service.dashboard_key(current_user.id))
    return {"status": "deleted", "id": resume_id}
