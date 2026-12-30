# CareerLens AI — Project Progress Log

**Last updated:** 2026-12-29

## Verified Environment & Audit (Phase 0)

- Repository: `D:\Projects\careerlens-ai` (remote `origin`: `https://github.com/sanasinha2005/careerlens-ai.git`, branch `main`)
- Disk space: `C:` ~5.21 GB free, `D:` ~126.27 GB free (pip cache kept on `D:\Projects\careerlens-ai\.cache\pip`; heavy PyTorch/ML packages kept optional in `backend/requirements-ml.txt`)
- Python: `3.12.0` (`backend\.venv`)
- Docker: `29.10.2` running; `careerlens-mysql` (`mysql:8.4`) healthy on `127.0.0.1:3307->3306/tcp`
- `.env`, `backend/.env`, and `frontend/.env` present (values never inspected/logged)

## Completed Milestones

| Phase | Area | Status | Verification |
|---|---|---|---|
| 0 | Workspace & environment audit | Done | Git, Docker, MySQL `SELECT 1`, disk space, venv checked |
| 1 | Scaffold, FastAPI, React, API connectivity | Done | Replaced placeholder health page with full app; Vite build & lint run |
| 2 | MySQL 8.4, SQLAlchemy 2.x, Alembic | Done | Initial migration `2c0b95fe2f80_initial_careerlens_schema.py` generated & applied cleanly to MySQL 8.4 (10 tables + FKs + indexes) |
| 3 | Auth, security & profile API | Done | Argon2id hashing, in-memory JWT + rotating HTTP-only refresh cookie, rate limiter, CSRF origin check, account delete (`DELETE` confirmation) |
| 4 | Resume management | Done | PyMuPDF extraction, `%PDF-` signature validation, size/page limits, randomized storage keys, scanned PDF detection, manual text paste fallback, authorized download & delete cleanup |
| 5 | Job CRUD & skill taxonomy | Done | Curated taxonomy (`skills_taxonomy.json`), boundary-safe matching (`Java` vs `JavaScript`, `C++`, `C#`, `.NET`, `Go`), required/preferred/unknown evidence extraction |
| 6 | Matching engine | Done | `baseline-tfidf-v1` (70% skills / 30% TF-IDF) + optional CPU `hybrid-v1` (`sentence-transformers` adapter), weight renormalization, input fingerprinting, disclaimers |
| 7 | Recommendations & learning roadmap | Done | Grounded truthful resume suggestions, prioritized roadmap items with verified official docs URLs, persisted completion, role/skill interview questions |
| 8 | Application tracker & analytics | Done | Board & table views, status event history, real Recharts dashboard summary (`avg alignment by method`, status counts, top recurring missing required skills, upcoming events) |
| 9 | RabbitMQ / Celery / Redis | Done | Durable queue `careerlens.analysis`, concurrency 1, idempotent execution, `acks_late=True`, optional Redis cache & rate limiting, dev `BackgroundTasks` auto-fallback |
| 10 | Frontend UI & tests | Done | All 9 routes implemented, responsive sidebar/mobile drawer, empty/loading/error states, backend pytest suite passing |
| 11 | Production Docker / Nginx / CI | Done | Multi-stage Dockerfiles (non-root backend), `compose.prod.yaml` (private network), Nginx reverse proxy + SSL template, deploy/backup scripts, `.github/workflows/ci.yml` |
| 12 | AWS EC2 deployment | Ready (awaiting approval) | Runbook & scripts complete in `docs/deployment.md`; no billable AWS resources provisioned |

## Notes & Decisions

- Default matching runs in lean `baseline-tfidf-v1` mode so the project requires zero paid APIs and does not bloat `C:` or require a GPU. Optional CPU embeddings live in `backend/requirements-ml.txt`.
- PyMuPDF (`fitz`) license is AGPLv3; documented in `docs/architecture.md`.
- `POST /api/v1/demo/seed` loads clearly labeled fictional sample data into the authenticated user's account for easy portfolio exploration.
