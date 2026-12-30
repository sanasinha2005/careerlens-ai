# CareerLens AI — REST API Reference

Base prefix: `/api/v1`. Interactive Swagger docs are enabled at `/docs` in development and disabled by default when `ENVIRONMENT=production` (`ENABLE_DOCS=false`).

## Health
- `GET /health` — Application liveness, version, environment, matching mode.
- `GET /health/db` — Database readiness (`SELECT 1`); returns `503` on outage.

## Authentication & Profile
- `POST /auth/register` — Create user (Argon2id password hash), issue short-lived JWT + HTTP-only refresh cookie.
- `POST /auth/login` — Authenticate user, rate limited (`429`).
- `POST /auth/refresh` — Rotate HTTP-only refresh session cookie and return new access token.
- `POST /auth/logout` — Revoke refresh session hash in DB and clear cookie.
- `GET /users/me` — Read authenticated user profile.
- `PATCH /users/me` — Update `name` or `headline`.
- `DELETE /users/me` — Delete account and all associated DB rows/files (requires `{"confirmation": "DELETE"}`).

## Resumes
- `POST /resumes` — Multipart PDF upload (`.pdf`, `%PDF-` signature, max 5 MB), PyMuPDF text extraction, skill extraction.
- `POST /resumes/text` — Manual pasted-text resume fallback (e.g., for scanned/image-only PDFs).
- `GET /resumes` — List owned resumes and parse statuses.
- `GET /resumes/{id}` — Full extracted text and detected skills with evidence.
- `GET /resumes/{id}/download` — Authorized PDF file download.
- `DELETE /resumes/{id}` — Remove resume record, cascading analyses, and stored file.

## Jobs
- `POST /jobs` — Create job description and auto-extract required/preferred skills.
- `GET /jobs?q=&work_mode=` — List/search/filter owned jobs.
- `GET /jobs/{id}` — Job details and grouped skills.
- `PATCH /jobs/{id}` — Update job (re-extracts skills when description changes).
- `DELETE /jobs/{id}` — Delete job and cascading analyses/applications.

## Analyses & Roadmaps
- `POST /analyses` — Start or reuse identical analysis (`202 Accepted` with `status_url`).
- `GET /analyses?status=` — List analysis history.
- `GET /analyses/{id}` — Status, scores, weights, matched/missing skills with evidence, suggestions, interview questions, disclaimer.
- `POST /analyses/{id}/retry` — Re-queue a failed analysis.
- `DELETE /analyses/{id}` — Delete analysis and roadmap.
- `GET /analyses/{id}/roadmap` — Ordered learning roadmap with progress metrics.
- `PATCH /analyses/{id}/roadmap/{item_id}` — Toggle `completed` state (persisted).

## Applications & Dashboard
- `POST /applications` — Track a saved job (`saved|applied|interview|offer|rejected|withdrawn`).
- `GET /applications?status=` — List tracked applications with latest score & event history.
- `PATCH /applications/{id}` — Update status, interview date, notes (records `application_events` on status change).
- `DELETE /applications/{id}` — Remove tracker entry.
- `GET /dashboard/summary` — Real aggregate metrics, status counts, avg alignment by method/version, recurring missing required skills, upcoming events.
- `POST /demo/seed` — Load clearly labeled fictional sample resume/jobs/analyses for the current user (gated by `ALLOW_DEMO_SEED`).
