from __future__ import annotations

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(401, "AUTH_REQUIRED", "Authentication is required to access this resource.")
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except (jwt.ExpiredSignatureError,):
        raise AppError(401, "TOKEN_EXPIRED", "Your session token has expired. Please refresh or sign in again.")
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise AppError(401, "INVALID_TOKEN", "Invalid authentication token.")

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise AppError(401, "INVALID_TOKEN", "Account is unavailable.")
    return user
