
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.api.v1.health import router as health_router


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI-powered career intelligence platform"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

app.include_router(
    health_router,
    prefix=settings.API_PREFIX
)


@app.get("/", tags=["Root"])
def root():
    return {
        "message": "Welcome to CareerLens AI",
        "version": settings.APP_VERSION,
        "docs": "/docs"
    }
