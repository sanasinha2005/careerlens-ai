from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent

_INSECURE_DEFAULTS = {
    "",
    "change-me",
    "changeme",
    "secret",
    "dev-secret-change-me",
    "your-secret-key",
    "your_jwt_secret",
    "your_database_password",
}


class Settings(BaseSettings):
    APP_NAME: str = "CareerLens AI"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: Literal["development", "test", "staging", "production"] = "development"
    API_PREFIX: str = "/api/v1"
    ENABLE_DOCS: bool | None = None
    LOG_LEVEL: str = "INFO"

    # Database
    DB_HOST: str = "127.0.0.1"
    DB_PORT: int = 3307
    DB_NAME: str = "careerlens"
    DB_USER: str = "careerlens_user"
    DB_PASSWORD: str = ""
    DATABASE_URL_OVERRIDE: str | None = None

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Auth & Security
    JWT_SECRET: str = "dev-only-insecure-secret-key-please-override-in-env-32bytes"
    JWT_ALGORITHM: str = "HS256"
    JWT_ISSUER: str = "careerlens-ai"
    JWT_AUDIENCE: str = "careerlens-ai-web"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    REFRESH_COOKIE_NAME: str = "careerlens_refresh_token"
    REFRESH_COOKIE_SECURE: bool | None = None
    REFRESH_COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    AUTH_RATE_LIMIT_REQUESTS: int = 20
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60

    # Uploads & Storage
    UPLOAD_DIR: str = str(PROJECT_ROOT / "uploads")
    MAX_UPLOAD_BYTES: int = 5 * 1024 * 1024  # 5 MB
    MAX_PDF_PAGES: int = 25
    MAX_EXTRACTED_CHARS: int = 200_000

    # Async Tasks / Broker / Cache
    CELERY_BROKER_URL: str | None = None
    CELERY_RESULT_BACKEND: str | None = None
    REDIS_URL: str | None = None
    ASYNC_DISPATCH_MODE: Literal["auto", "celery", "background", "sync"] = "auto"

    # Matching & ML
    MATCHING_MODE: Literal["auto", "baseline", "hybrid"] = "auto"
    EMBEDDING_MODEL_NAME: str = "sentence-transformers/all-MiniLM-L6-v2"
    MODEL_CACHE_DIR: str = str(PROJECT_ROOT / ".cache" / "models")
    MATCHING_WEIGHT_SEMANTIC: float = 0.50
    MATCHING_WEIGHT_SKILLS: float = 0.35
    MATCHING_WEIGHT_KEYWORDS: float = 0.15

    # Demo / Portfolio helpers
    ALLOW_DEMO_SEED: bool = True

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def normalize_cors(cls, value: str | list[str]) -> str:
        if isinstance(value, list):
            return ",".join(str(v).strip() for v in value if str(v).strip())
        return value

    @field_validator("MAX_UPLOAD_BYTES")
    @classmethod
    def validate_upload_size(cls, value: int) -> int:
        if value <= 0 or value > 25 * 1024 * 1024:
            raise ValueError("MAX_UPLOAD_BYTES must be between 1 byte and 25 MB")
        return value

    @field_validator("ACCESS_TOKEN_EXPIRE_MINUTES")
    @classmethod
    def validate_access_ttl(cls, value: int) -> int:
        if value < 1 or value > 1440:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be between 1 and 1440")
        return value

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        if self.ENVIRONMENT == "production":
            if self.JWT_SECRET.strip().lower() in _INSECURE_DEFAULTS or len(self.JWT_SECRET) < 32:
                raise ValueError(
                    "JWT_SECRET must be set to a unique random value of at least 32 characters in production"
                )
            if self.JWT_SECRET.startswith("dev-only-"):
                raise ValueError("Default development JWT_SECRET is forbidden in production")
            if not self.DATABASE_URL_OVERRIDE and self.DB_PASSWORD.strip().lower() in _INSECURE_DEFAULTS:
                raise ValueError("DB_PASSWORD must be configured with a non-default password in production")
            if "*" in self.cors_origins_list:
                raise ValueError("Wildcard CORS origin is forbidden in production")
        if self.ENABLE_DOCS is None:
            self.ENABLE_DOCS = self.ENVIRONMENT != "production"
        if self.REFRESH_COOKIE_SECURE is None:
            self.REFRESH_COOKIE_SECURE = self.ENVIRONMENT == "production"
        return self

    @property
    def cors_origins_list(self) -> list[str]:
        raw = self.CORS_ORIGINS.strip()
        if not raw:
            return []
        if raw.startswith("["):
            parsed = json.loads(raw)
            return [str(o).strip().rstrip("/") for o in parsed if str(o).strip()]
        return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]

    @property
    def DATABASE_URL(self) -> URL | str:
        if self.DATABASE_URL_OVERRIDE:
            return self.DATABASE_URL_OVERRIDE
        return URL.create(
            drivername="mysql+pymysql",
            username=self.DB_USER,
            password=self.DB_PASSWORD,
            host=self.DB_HOST,
            port=self.DB_PORT,
            database=self.DB_NAME,
            query={"charset": "utf8mb4"},
        )

    @property
    def upload_path(self) -> Path:
        path = Path(self.UPLOAD_DIR)
        if not path.is_absolute():
            path = (BACKEND_DIR / path).resolve()
        return path

    @property
    def effective_docs_url(self) -> str | None:
        return "/docs" if self.ENABLE_DOCS else None

    @property
    def effective_redoc_url(self) -> str | None:
        return "/redoc" if self.ENABLE_DOCS else None

    @property
    def effective_openapi_url(self) -> str | None:
        return "/openapi.json" if self.ENABLE_DOCS else None

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env") if (BACKEND_DIR / ".env").exists() else ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

# Ensure model cache stays on configured location (e.g. D: drive locally)
if settings.MODEL_CACHE_DIR:
    os.environ.setdefault("HF_HOME", settings.MODEL_CACHE_DIR)
    os.environ.setdefault("SENTENCE_TRANSFORMERS_HOME", settings.MODEL_CACHE_DIR)
