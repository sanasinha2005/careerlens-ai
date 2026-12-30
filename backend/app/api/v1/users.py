from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.cache import cache_service
from app.core.config import settings
from app.core.errors import AppError
from app.db.session import get_db
from app.models.resume import Resume
from app.models.user import User
from app.schemas.auth import DeleteAccountRequest, UserResponse, UserUpdateRequest
from app.services.storage import storage_service

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserResponse)
def read_profile(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


@router.patch("/me", response_model=UserResponse)
def update_profile(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.name is not None:
        current_user.name = payload.name
    if payload.headline is not None:
        current_user.headline = payload.headline.strip() or None
    db.commit()
    db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.delete("/me")
def delete_account(
    payload: DeleteAccountRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.confirmation.strip() != "DELETE":
        raise AppError(
            400,
            "CONFIRMATION_REQUIRED",
            "Please type DELETE to confirm permanent account and data deletion.",
        )

    storage_keys = list(
        db.scalars(select(Resume.storage_key).where(Resume.user_id == current_user.id)).all()
    )
    user_id = current_user.id
    db.delete(current_user)
    db.commit()

    # Best-effort file cleanup after DB transaction commits
    for key in storage_keys:
        storage_service.delete(key)

    cache_service.delete(cache_service.dashboard_key(user_id))
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        httponly=True,
        secure=bool(settings.REFRESH_COOKIE_SECURE),
        samesite=settings.REFRESH_COOKIE_SAMESITE,
        path=f"{settings.API_PREFIX}/auth",
    )
    return {"status": "deleted", "message": "Account and all associated data have been deleted."}
