from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.rate_limit import rate_limiter
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    password_needs_rehash,
    verify_origin_for_cookie_request,
    verify_password,
)
from app.db.session import get_db
from app.models.user import RefreshSession, User
from app.schemas.auth import (
    AuthTokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
)
from app.utils.time import utc_now

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _client_key(request: Request, action: str) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    host = forwarded or (request.client.host if request.client else "unknown")
    return f"auth:{action}:{host}"


def _set_refresh_cookie(response: Response, raw_token: str) -> None:
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=bool(settings.REFRESH_COOKIE_SECURE),
        samesite=settings.REFRESH_COOKIE_SAMESITE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=f"{settings.API_PREFIX}/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        httponly=True,
        secure=bool(settings.REFRESH_COOKIE_SECURE),
        samesite=settings.REFRESH_COOKIE_SAMESITE,
        path=f"{settings.API_PREFIX}/auth",
    )


def _issue_session(db: Session, user: User, response: Response, request: Request) -> AuthTokenResponse:
    raw_refresh, refresh_hash = generate_refresh_token()
    session_row = RefreshSession(
        user_id=user.id,
        token_hash=refresh_hash,
        expires_at=utc_now() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        user_agent=(request.headers.get("User-Agent") or "")[:300] or None,
    )
    db.add(session_row)
    db.commit()

    access_token, expires_in = create_access_token(user.id, user.email)
    _set_refresh_cookie(response, raw_refresh)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserResponse.model_validate(user),
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=201)
def register(
    payload: UserRegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    rate_limiter.check(_client_key(request, "register"))
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise AppError(
            409,
            "EMAIL_ALREADY_EXISTS",
            "An account with this email address already exists.",
        )

    user = User(
        email=payload.email,
        name=payload.name,
        headline=(payload.headline.strip() if payload.headline else None) or None,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()
    return _issue_session(db, user, response, request)


@router.post("/login", response_model=AuthTokenResponse)
def login(
    payload: UserLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    rate_limiter.check(_client_key(request, "login"))
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise AppError(
            401,
            "INVALID_CREDENTIALS",
            "Invalid email or password.",
        )

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        db.flush()

    return _issue_session(db, user, response, request)


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh_session(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    if not verify_origin_for_cookie_request(
        request.headers.get("Origin"),
        request.headers.get("Referer"),
    ):
        raise AppError(403, "CSRF_ORIGIN_INVALID", "Request origin is not permitted.")

    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise AppError(401, "REFRESH_REQUIRED", "No active session cookie found.")

    token_hash = hash_token(raw_refresh)
    session_row = db.scalar(
        select(RefreshSession).where(RefreshSession.token_hash == token_hash)
    )
    now = utc_now()
    if session_row is None or session_row.revoked_at is not None or session_row.expires_at <= now:
        _clear_refresh_cookie(response)
        raise AppError(401, "INVALID_REFRESH_TOKEN", "Session has expired or been revoked. Please sign in again.")

    user = db.get(User, session_row.user_id)
    if user is None or not user.is_active:
        session_row.revoked_at = now
        db.commit()
        _clear_refresh_cookie(response)
        raise AppError(401, "INVALID_REFRESH_TOKEN", "Account is no longer active.")

    # Rotate refresh token on every refresh.
    session_row.revoked_at = now
    return _issue_session(db, user, response, request)


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    if not verify_origin_for_cookie_request(
        request.headers.get("Origin"),
        request.headers.get("Referer"),
    ):
        raise AppError(403, "CSRF_ORIGIN_INVALID", "Request origin is not permitted.")

    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if raw_refresh:
        token_hash = hash_token(raw_refresh)
        db.execute(
            update(RefreshSession)
            .where(RefreshSession.token_hash == token_hash, RefreshSession.revoked_at.is_(None))
            .values(revoked_at=utc_now())
        )
        db.commit()

    _clear_refresh_cookie(response)
    return {
        "status": "logged_out",
        "note": "Refresh session revoked. Any already-issued access token expires naturally after its short TTL.",
    }
