from __future__ import annotations

import logging
import re
from dataclasses import dataclass

from app.core.config import settings

logger = logging.getLogger(__name__)

PDF_SIGNATURE = b"%PDF-"


@dataclass
class ParseResult:
    status: str  # "ready" | "failed"
    text: str
    page_count: int
    error_code: str | None = None
    error_message: str | None = None


def _clean_extracted_text(raw: str) -> str:
    # Normalize CRLF/CR and collapse excessive horizontal whitespace while preserving line breaks
    text = raw.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", " ")
    cleaned_lines: list[str] = []
    blank_streak = 0
    for line in text.split("\n"):
        normalized = re.sub(r"[ \t\u00a0]+", " ", line).strip()
        if not normalized:
            blank_streak += 1
            if blank_streak <= 1:
                cleaned_lines.append("")
        else:
            blank_streak = 0
            cleaned_lines.append(normalized)
    result = "\n".join(cleaned_lines).strip()
    if len(result) > settings.MAX_EXTRACTED_CHARS:
        result = result[: settings.MAX_EXTRACTED_CHARS]
    return result


def validate_pdf_bytes(data: bytes, filename: str, content_type: str | None) -> tuple[bool, str | None, str | None]:
    if not data:
        return False, "EMPTY_FILE", "The uploaded file is empty."
    if len(data) > settings.MAX_UPLOAD_BYTES:
        max_mb = settings.MAX_UPLOAD_BYTES / (1024 * 1024)
        return False, "FILE_TOO_LARGE", f"PDF exceeds the maximum allowed size of {max_mb:.0f} MB."
    lower_name = (filename or "").lower()
    if not lower_name.endswith(".pdf"):
        return False, "UNSUPPORTED_FORMAT", "Only PDF resume files (.pdf) are supported."
    allowed_mimes = {"application/pdf", "application/x-pdf", "application/octet-stream", ""}
    if content_type and content_type.split(";")[0].strip().lower() not in allowed_mimes:
        return False, "UNSUPPORTED_MEDIA_TYPE", "File content type must be application/pdf."
    # Check magic signature within first 1024 bytes per PDF spec tolerance
    if PDF_SIGNATURE not in data[:1024]:
        return False, "INVALID_PDF_SIGNATURE", "The uploaded file is not a valid PDF document."
    return True, None, None


def extract_text_from_pdf(data: bytes) -> ParseResult:
    try:
        import pymupdf as fitz  # PyMuPDF
    except ImportError as exc:
        logger.error("PyMuPDF is not installed: %s", exc)
        return ParseResult(
            status="failed",
            text="",
            page_count=0,
            error_code="PARSER_UNAVAILABLE",
            error_message="PDF parsing library is unavailable on the server.",
        )

    doc = None
    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception:
        return ParseResult(
            status="failed",
            text="",
            page_count=0,
            error_code="CORRUPT_PDF",
            error_message="Could not read this PDF file. Please verify it is not corrupted and re-upload.",
        )

    try:
        if doc.is_encrypted:
            return ParseResult(
                status="failed",
                text="",
                page_count=len(doc),
                error_code="ENCRYPTED_PDF",
                error_message="This PDF is password-protected. Please upload an unlocked copy or paste text manually.",
            )

        page_count = len(doc)
        if page_count == 0:
            return ParseResult(
                status="failed",
                text="",
                page_count=0,
                error_code="EMPTY_PDF",
                error_message="The uploaded PDF has no pages.",
            )
        if page_count > settings.MAX_PDF_PAGES:
            return ParseResult(
                status="failed",
                text="",
                page_count=page_count,
                error_code="TOO_MANY_PAGES",
                error_message=f"PDF has {page_count} pages, exceeding the limit of {settings.MAX_PDF_PAGES} pages.",
            )

        pages_text: list[str] = []
        total_chars = 0
        for page in doc:
            page_text = page.get_text("text") or ""
            pages_text.append(page_text)
            total_chars += len(page_text)
            if total_chars >= settings.MAX_EXTRACTED_CHARS:
                break

        cleaned = _clean_extracted_text("\n\n".join(pages_text))
        if len(cleaned) < 25:
            return ParseResult(
                status="failed",
                text="",
                page_count=page_count,
                error_code="SCANNED_OR_EMPTY_PDF",
                error_message=(
                    "No selectable text could be extracted from this PDF. It may be scanned or image-only. "
                    "Please upload a text-based PDF or use the manual text paste option."
                ),
            )

        return ParseResult(
            status="ready",
            text=cleaned,
            page_count=page_count,
        )
    except Exception:
        logger.exception("Unexpected error while extracting text from PDF")
        return ParseResult(
            status="failed",
            text="",
            page_count=0,
            error_code="PARSE_FAILED",
            error_message="An unexpected error occurred while reading this PDF. You can paste resume text manually.",
        )
    finally:
        if doc is not None:
            doc.close()


def normalize_pasted_text(text: str) -> ParseResult:
    cleaned = _clean_extracted_text(text)
    if len(cleaned) < 25:
        return ParseResult(
            status="failed",
            text="",
            page_count=0,
            error_code="TEXT_TOO_SHORT",
            error_message="Please provide at least 25 characters of resume text.",
        )
    return ParseResult(status="ready", text=cleaned, page_count=1)
