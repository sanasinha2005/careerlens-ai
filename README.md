# CareerLens AI

A full-stack AI-assisted career preparation and application lifecycle platform. Upload resume PDFs, save job descriptions, inspect explainable skill alignment and evidence, follow a personalized learning roadmap, practice role-specific interview questions, and track applications through interviews and outcomes.

> **Disclaimer:** CareerLens AI is a self-assessment and career-development tool, not an automated hiring decision system. Alignment scores estimate text and skill overlap against the supplied job description and do not predict hiring probability or personal ability.

## Key Features

- **Secure Authentication & Isolation**: Argon2id password hashing, short-lived JWT access tokens kept in memory, rotating HTTP-only refresh cookie sessions backed by SHA-256 hashes in MySQL, rate limiting, CSRF origin checks, strict per-user resource ownership, and full account deletion.
- **Resume Management**: PDF upload (`.pdf`, magic-byte validation, 5 MB limit, page limit) parsed locally with PyMuPDF (`fitz`), private randomized storage keys, skill extraction with evidence, authorized download, plus a manual text-paste fallback for scanned/image-only PDFs.
- **Job Descriptions & Skill Taxonomy**: Save/search/filter jobs with automatic canonical skill extraction across 80+ curated skills (handling `C++`, `C#`, `.NET`, `Node.js`, `CI/CD`, `Java` vs `JavaScript`, and `Go` boundary matching) classified as required, preferred, or general.
- **Explainable Matching Engine**: Versioned weighted scoring (`baseline-tfidf-v1` out of the box with 70% required-skill coverage + 30% TF-IDF cosine similarity; optional CPU-only `hybrid-v1` with `sentence-transformers` via `backend/requirements-ml.txt`). Zero paid external APIs required.
- **Grounded Preparation & Roadmaps**: Truthful resume improvement suggestions, prioritized learning tasks with official documentation links and persisted completion state, and role/skill-specific interview practice questions.
- **Application Tracker & Analytics**: Kanban board and table views across `saved`, `applied`, `interview`, `offer`, `rejected`, and `withdrawn` states with status event history, notes, upcoming dates, and real Recharts dashboard analytics (no fake metrics).
- **Async Worker Architecture**: RabbitMQ + Celery worker (`careerlens.analysis` durable queue, concurrency 1, idempotent state transitions, `acks_late=True`), optional Redis owner-scoped cache/rate limiter, and automatic local `BackgroundTasks` fallback when `CELERY_BROKER_URL` is unset in development.
- **Deployment Ready**: Multi-stage Dockerfiles, private-network `compose.prod.yaml`, Nginx reverse proxy with SPA fallback & SSL template, deployment/backup scripts, and GitHub Actions CI.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Axios, Recharts, Lucide React |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.x, PyMySQL, Alembic |
| Auth | Argon2id (`argon2-cffi`), JWT (`PyJWT`), HTTP-only rotating refresh cookies |
| Parsing & NLP | PyMuPDF (`fitz`), curated skill taxonomy, scikit-learn TF-IDF (optional CPU Sentence Transformers) |
| Async & Cache | RabbitMQ, Celery, Redis (optional in dev) |
| Database | MySQL 8.4 Community Edition (InnoDB, `utf8mb4`) |
| Infrastructure | Docker, Docker Compose, Nginx, GitHub Actions, AWS EC2 (target deployment) |

## Quick Start (Local Development)

### 1. Start MySQL via Docker Compose

Copy `.env.example` to `.env` (and `backend/.env.example` to `backend/.env`, `frontend/.env.example` to `frontend/.env`), setting matching database credentials and a strong `JWT_SECRET`.

```powershell
# Project root — database only (or add `--profile async` for RabbitMQ, Redis & Celery worker)
docker compose up -d mysql
docker compose ps
```

### 2. Run the Backend & Migrations

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
alembic upgrade head
python -m uvicorn app.main:app --reload
```

API runs at `http://127.0.0.1:8000` (Swagger docs at `/docs` in development).

### 3. Run the Frontend

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. After creating an account, you can upload a PDF or click **Load fictional sample data** on the Dashboard (or Settings) to explore immediately with clearly labeled synthetic records.

## Running Tests & Quality Checks

```powershell
# Backend tests (runs on an isolated temporary SQLite DB — never touches dev MySQL)
cd backend
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m pip check

# Frontend lint, type-check & production build
cd frontend
npm run lint
npm run build
```

## Production Deployment (AWS EC2)

See [docs/deployment.md](docs/deployment.md) for the complete cost-gated AWS EC2 deployment workflow, HTTPS/Certbot template, backup/restore procedure, and cleanup checklist. Do **not** provision billable cloud resources without verifying account credits, billing alerts, and explicit owner approval.

## Documentation

- [docs/architecture.md](docs/architecture.md) — System design, scoring formula, and licensing notes
- [docs/api.md](docs/api.md) — REST API endpoint reference
- [docs/deployment.md](docs/deployment.md) — AWS EC2 production deployment & operations guide
- [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) — Verified milestone and test log
