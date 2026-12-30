from __future__ import annotations

import pymupdf as fitz  # PyMuPDF
from fastapi.testclient import TestClient

from tests.conftest import register_and_get_headers


def _build_synthetic_pdf(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 72), text, fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


def test_pdf_upload_validation_and_full_user_journey(client: TestClient):
    headers, _ = register_and_get_headers(client, email="journey@example.com")

    # Reject non-PDF extension
    bad_ext = client.post(
        "/api/v1/resumes",
        files={"file": ("resume.txt", b"not a pdf", "text/plain")},
        headers=headers,
    )
    assert bad_ext.status_code == 415

    # Reject fake PDF missing %PDF- header
    fake_pdf = client.post(
        "/api/v1/resumes",
        files={"file": ("fake.pdf", b"not actually pdf bytes", "application/pdf")},
        headers=headers,
    )
    assert fake_pdf.status_code == 415

    # Valid synthetic PDF upload with path traversal characters in filename
    pdf_bytes = _build_synthetic_pdf(
        "Synthetic Candidate Resume\n"
        "Skills: Python, FastAPI, React, TypeScript, MySQL, SQLAlchemy, pytest, Git.\n"
        "Built REST APIs and responsive web dashboards with Tailwind CSS."
    )
    upload = client.post(
        "/api/v1/resumes",
        files={"file": ("../../evil/synthetic_resume.pdf", pdf_bytes, "application/pdf")},
        data={"label": "Synthetic v1"},
        headers=headers,
    )
    assert upload.status_code == 201, upload.text
    resume = upload.json()
    assert resume["parse_status"] == "ready"
    assert "/" not in resume["original_filename"]
    assert ".." not in resume["original_filename"]
    assert resume["skill_count"] >= 4

    # Download works for owner
    dl = client.get(f"/api/v1/resumes/{resume['id']}/download", headers=headers)
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-")

    # Create job
    job_res = client.post(
        "/api/v1/jobs",
        json={
            "company": "Demo Tech",
            "title": "Full-Stack Developer",
            "location": "Remote",
            "work_mode": "remote",
            "description": (
                "Required Qualifications:\n"
                "- Python, FastAPI, React, TypeScript, and MySQL.\n"
                "- Docker and Celery experience required.\n"
                "Preferred Qualifications:\n"
                "- Redis and AWS EC2."
            ),
        },
        headers=headers,
    )
    assert job_res.status_code == 201
    job = job_res.json()

    # Run analysis (sync dispatch in test fixture)
    an_res = client.post(
        "/api/v1/analyses",
        json={"resume_id": resume["id"], "job_id": job["id"]},
        headers=headers,
    )
    assert an_res.status_code == 202
    analysis_id = an_res.json()["id"]

    # Idempotent reuse on identical inputs
    reuse = client.post(
        "/api/v1/analyses",
        json={"resume_id": resume["id"], "job_id": job["id"]},
        headers=headers,
    )
    assert reuse.status_code == 202
    assert reuse.json()["id"] == analysis_id
    assert reuse.json()["reused"] is True

    # Read analysis report
    detail = client.get(f"/api/v1/analyses/{analysis_id}", headers=headers)
    assert detail.status_code == 200
    body = detail.json()
    assert body["status"] == "succeeded"
    assert body["scores"]["overall"] is not None
    assert len(body["matched_skills"]) >= 3
    assert len(body["missing_skills"]) >= 2

    # Roadmap toggle persists
    rm = client.get(f"/api/v1/analyses/{analysis_id}/roadmap", headers=headers)
    assert rm.status_code == 200
    first_item = rm.json()["items"][0]
    toggled = client.patch(
        f"/api/v1/analyses/{analysis_id}/roadmap/{first_item['id']}",
        json={"completed": True},
        headers=headers,
    )
    assert toggled.status_code == 200
    assert toggled.json()["completed"] is True

    # Track application & status event history
    app_res = client.post(
        "/api/v1/applications",
        json={"job_id": job["id"], "status": "applied", "notes": "Submitted portfolio link"},
        headers=headers,
    )
    assert app_res.status_code == 201
    app_id = app_res.json()["id"]
    upd = client.patch(
        f"/api/v1/applications/{app_id}",
        json={"status": "interview", "event_note": "Technical screen scheduled"},
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "interview"
    assert len(upd.json()["events"]) == 2

    # Dashboard reflects real persisted stats
    dash = client.get("/api/v1/dashboard/summary", headers=headers)
    assert dash.status_code == 200
    summary = dash.json()
    assert summary["total_resumes"] == 1
    assert summary["total_jobs"] == 1
    assert summary["total_applications"] == 1
    assert summary["succeeded_analyses"] == 1
    assert summary["roadmap_tasks_completed"] == 1
    assert len(summary["top_missing_skills"]) >= 1

    # Delete resume cascades cleanup cleanly
    del_res = client.delete(f"/api/v1/resumes/{resume['id']}", headers=headers)
    assert del_res.status_code == 200
    assert client.get(f"/api/v1/resumes/{resume['id']}", headers=headers).status_code == 404
    assert client.get(f"/api/v1/analyses/{analysis_id}", headers=headers).status_code == 404


def test_scanned_blank_pdf_fails_gracefully(client: TestClient):
    headers, _ = register_and_get_headers(client, email="scan@example.com")
    doc = fitz.open()
    doc.new_page()  # blank page, no text
    blank_bytes = doc.tobytes()
    doc.close()

    res = client.post(
        "/api/v1/resumes",
        files={"file": ("blank.pdf", blank_bytes, "application/pdf")},
        headers=headers,
    )
    assert res.status_code == 201
    body = res.json()
    assert body["parse_status"] == "failed"
    assert body["parse_error_code"] == "SCANNED_OR_EMPTY_PDF"


def test_demo_seed_endpoint(client: TestClient):
    headers, _ = register_and_get_headers(client, email="demo@example.com")
    seed = client.post("/api/v1/demo/seed", headers=headers)
    assert seed.status_code == 201
    dash = client.get("/api/v1/dashboard/summary", headers=headers).json()
    assert dash["total_resumes"] == 1
    assert dash["total_jobs"] == 2
    assert dash["succeeded_analyses"] == 2
