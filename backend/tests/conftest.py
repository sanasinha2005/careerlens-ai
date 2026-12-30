from __future__ import annotations

import os
import tempfile
from collections.abc import Generator
from pathlib import Path

# Configure isolated test environment BEFORE importing app modules.
_TEST_TMP = Path(tempfile.mkdtemp(prefix="careerlens_test_"))
os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL_OVERRIDE"] = f"sqlite:///{(_TEST_TMP / 'test.db').as_posix()}"
os.environ["JWT_SECRET"] = "test-only-jwt-secret-key-at-least-32-characters-long"
os.environ["UPLOAD_DIR"] = str(_TEST_TMP / "uploads")
os.environ["ASYNC_DISPATCH_MODE"] = "sync"
os.environ["MATCHING_MODE"] = "baseline"
os.environ["REDIS_URL"] = ""
os.environ["CELERY_BROKER_URL"] = ""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.rate_limit import rate_limiter
from app.db.base import Base, import_all_models
from app.db.session import get_db
from app.main import app

import_all_models()


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_path = tmp_path / "isolated.db"
    engine = create_engine(
        f"sqlite:///{db_path.as_posix()}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_conn, _connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    from app.services import storage as storage_module

    test_storage = storage_module.LocalStorageService(root_dir=tmp_path / "uploads")
    monkeypatch.setattr("app.api.v1.resumes.storage_service", test_storage)
    monkeypatch.setattr("app.api.v1.users.storage_service", test_storage)
    rate_limiter.reset()

    def override_get_db() -> Generator[Session, None, None]:
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.clear()


def register_and_get_headers(client: TestClient, email: str = "alex@example.com", name: str = "Alex Rivera", password: str = "StrongPass123!") -> tuple[dict[str, str], dict]:
    res = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": password, "headline": "Software Engineer"},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    return {"Authorization": f"Bearer {body['access_token']}"}, body
