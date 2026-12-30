from __future__ import annotations

import logging
import os
import re
import uuid
from pathlib import Path

from app.core.config import settings
from app.core.errors import AppError

logger = logging.getLogger(__name__)

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_display_filename(filename: str | None) -> str:
    if not filename:
        return "resume.pdf"
    # Strip any Windows or POSIX directory components
    base = os.path.basename(filename.replace("\\", "/"))
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip("._ ")
    if not cleaned:
        return "resume.pdf"
    return cleaned[:200]


class LocalStorageService:
    """Private local filesystem storage keyed by randomized UUID filenames."""

    def __init__(self, root_dir: Path | None = None) -> None:
        self.root_dir = (root_dir or settings.upload_path).resolve()

    def _ensure_root(self) -> None:
        self.root_dir.mkdir(parents=True, exist_ok=True)

    def _resolve_key(self, storage_key: str) -> Path:
        if "/" in storage_key or "\\" in storage_key or ".." in storage_key:
            raise AppError(400, "INVALID_STORAGE_KEY", "Invalid file reference")
        resolved = (self.root_dir / storage_key).resolve()
        if resolved.parent != self.root_dir:
            raise AppError(400, "INVALID_STORAGE_KEY", "Invalid file reference")
        return resolved

    def save_bytes(self, data: bytes, extension: str = ".pdf") -> str:
        self._ensure_root()
        ext = extension if extension.startswith(".") else f".{extension}"
        storage_key = f"{uuid.uuid4().hex}{ext}"
        target = self._resolve_key(storage_key)
        tmp_target = target.with_suffix(target.suffix + ".tmp")
        tmp_target.write_bytes(data)
        tmp_target.replace(target)
        return storage_key

    def read_bytes(self, storage_key: str) -> bytes:
        path = self._resolve_key(storage_key)
        if not path.is_file():
            raise AppError(404, "FILE_NOT_FOUND", "Stored resume file is unavailable")
        return path.read_bytes()

    def get_path(self, storage_key: str) -> Path:
        path = self._resolve_key(storage_key)
        if not path.is_file():
            raise AppError(404, "FILE_NOT_FOUND", "Stored resume file is unavailable")
        return path

    def delete(self, storage_key: str | None) -> bool:
        if not storage_key or storage_key.startswith("text:"):
            return False
        try:
            path = self._resolve_key(storage_key)
            if path.is_file():
                path.unlink()
                return True
        except Exception as exc:
            logger.warning("Failed to delete stored file %s: %s", storage_key, exc)
        return False


storage_service = LocalStorageService()
