# CareerLens AI — Project Architecture

See the full modular-monolith + async-worker specification implemented in this repository:

- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Axios (in-memory access tokens + HTTP-only cookie refresh interceptor), Recharts, Lucide React.
- **Backend (`backend/`)**: Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.x, PyMySQL, Alembic, Argon2id (`argon2-cffi`), JWT (`PyJWT`), PyMuPDF (`fitz`), scikit-learn TF-IDF, optional CPU Sentence Transformers.
- **Async Layer**: Celery + RabbitMQ (`careerlens.analysis` durable queue, concurrency 1, idempotent DB transitions, `acks_late=True`), with automatic FastAPI `BackgroundTasks` fallback when `CELERY_BROKER_URL` is unset in local development (`ASYNC_DISPATCH_MODE=auto`).
- **Cache / Rate Limiting**: Redis optional (`REDIS_URL`), owner-scoped dashboard cache with TTL and invalidation on mutations, plus sliding-window auth rate limiting (process-memory fallback when Redis is unset).
- **Database**: MySQL 8.4 InnoDB `utf8mb4`, 10 normalized tables with foreign keys, cascading deletes, unique constraints, and UTC timestamps.

## Scoring Specification (`app/services/matching.py`)

- **Hybrid mode** (when optional CPU `sentence-transformers` is installed & enabled):
  `0.50 × semantic + 0.35 × required_skill_coverage + 0.15 × tfidf_keyword_similarity`
- **Baseline mode** (default lean, zero paid APIs):
  `0.70 × required_skill_coverage + 0.30 × tfidf_keyword_similarity`
- Missing required-skill cues renormalize remaining weights transparently with a report warning.
- Output always includes a clear disclaimer: scores estimate alignment, never hiring probability.

## Third-Party Licensing Note

- **PyMuPDF (`fitz`)** is used for local PDF text extraction (AGPLv3 license). Verify licensing obligations before any proprietary redistribution.
- **scikit-learn**, **FastAPI**, **React**, **SQLAlchemy**, **Alembic**, **Celery**, **Redis**, **MySQL Community**, **RabbitMQ** are open-source.
