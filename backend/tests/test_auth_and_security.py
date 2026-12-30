from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.security import hash_password, verify_password
from tests.conftest import register_and_get_headers


def test_argon2id_password_hashing():
    pw = "MySecurePassword!99"
    hashed = hash_password(pw)
    assert hashed.startswith("$argon2id$")
    assert verify_password(pw, hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_health_endpoints(client: TestClient):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"

    db_res = client.get("/api/v1/health/db")
    assert db_res.status_code == 200
    assert db_res.json()["database"] == "connected"


def test_register_login_refresh_logout_and_delete(client: TestClient):
    headers, reg = register_and_get_headers(client, email="USER@Example.com")
    assert reg["user"]["email"] == "user@example.com"
    assert "password_hash" not in reg["user"]

    # Duplicate normalized email rejected
    dup = client.post(
        "/api/v1/auth/register",
        json={"name": "Dup", "email": "user@example.com", "password": "StrongPassword1!"},
    )
    assert dup.status_code == 409

    # Profile access works with bearer token and fails without it
    assert client.get("/api/v1/users/me").status_code == 401
    me = client.get("/api/v1/users/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["name"] == "Alex Rivera"

    # Update profile
    patch = client.patch("/api/v1/users/me", json={"headline": "Senior Backend Engineer"}, headers=headers)
    assert patch.status_code == 200
    assert patch.json()["headline"] == "Senior Backend Engineer"

    # Refresh rotates cookie and returns new token
    ref = client.post("/api/v1/auth/refresh")
    assert ref.status_code == 200
    assert ref.json()["access_token"]

    # Invalid login returns generic 401
    bad = client.post(
        "/api/v1/auth/login",
        json={"email": "user@example.com", "password": "wrong-password"},
    )
    assert bad.status_code == 401
    assert bad.json()["code"] == "INVALID_CREDENTIALS"

    # Logout revokes refresh session
    out = client.post("/api/v1/auth/logout")
    assert out.status_code == 200
    assert client.post("/api/v1/auth/refresh").status_code == 401

    # Re-login and delete account requires typed DELETE confirmation
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "user@example.com", "password": "StrongPass123!"},
    )
    assert login.status_code == 200
    new_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    bad_del = client.request("DELETE", "/api/v1/users/me", json={"confirmation": "nope"}, headers=new_headers)
    assert bad_del.status_code == 400
    ok_del = client.request("DELETE", "/api/v1/users/me", json={"confirmation": "DELETE"}, headers=new_headers)
    assert ok_del.status_code == 200
    assert client.get("/api/v1/users/me", headers=new_headers).status_code == 401


def test_ownership_isolation_between_users(client: TestClient):
    headers_a, _ = register_and_get_headers(client, email="alice@example.com", name="Alice")
    headers_b, _ = register_and_get_headers(client, email="bob@example.com", name="Bob")

    # Alice creates a resume and a job
    r_res = client.post(
        "/api/v1/resumes/text",
        json={
            "label": "Alice Resume",
            "text": "Alice Engineer skilled in Python, FastAPI, SQL, MySQL, React, TypeScript, and Docker containers.",
        },
        headers=headers_a,
    )
    assert r_res.status_code == 201
    resume_id = r_res.json()["id"]

    j_res = client.post(
        "/api/v1/jobs",
        json={
            "company": "Alice Corp",
            "title": "Python Engineer",
            "description": "Required:\n- Strong experience with Python, FastAPI, Docker, and MySQL.\nPreferred:\n- Familiarity with Redis.",
        },
        headers=headers_a,
    )
    assert j_res.status_code == 201
    job_id = j_res.json()["id"]

    # Bob cannot read, delete, or analyze Alice's resources (returns 404 to prevent ID enumeration)
    assert client.get(f"/api/v1/resumes/{resume_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/resumes/{resume_id}", headers=headers_b).status_code == 404
    assert client.get(f"/api/v1/jobs/{job_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/jobs/{job_id}", headers=headers_b).status_code == 404
    assert (
        client.post(
            "/api/v1/analyses",
            json={"resume_id": resume_id, "job_id": job_id},
            headers=headers_b,
        ).status_code
        == 404
    )
