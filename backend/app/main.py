from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.analyses import router as analyses_router
from app.api.v1.applications import router as applications_router
from app.api.v1.auth import router as auth_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.demo import router as demo_router
from app.api.v1.health import router as health_router
from app.api.v1.jobs import router as jobs_router
from app.api.v1.resumes import router as resumes_router
from app.api.v1.users import router as users_router
from app.core.config import settings
from app.core.errors import (
    RequestIDMiddleware,
    SecurityHeadersMiddleware,
    register_exception_handlers,
)

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "CareerLens AI — Resume–job alignment analysis, explainable skill gaps, "
        "personalized learning roadmaps, and application lifecycle tracking."
    ),
    docs_url=settings.effective_docs_url,
    redoc_url=settings.effective_redoc_url,
    openapi_url=settings.effective_openapi_url,
)

app.add_middleware(RequestIDMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID"],
)

register_exception_handlers(app)

for router in (
    health_router,
    auth_router,
    users_router,
    resumes_router,
    jobs_router,
    analyses_router,
    applications_router,
    dashboard_router,
    demo_router,
):
    app.include_router(router, prefix=settings.API_PREFIX)


@app.get("/", tags=["Root"])
def root():
    payload = {
        "message": f"Welcome to {settings.APP_NAME}",
        "version": settings.APP_VERSION,
        "api_prefix": settings.API_PREFIX,
    }
    if settings.ENABLE_DOCS:
        payload["docs"] = "/docs"
    return payload
