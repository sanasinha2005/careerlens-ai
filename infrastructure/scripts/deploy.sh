#!/usr/bin/env bash
set -euo pipefail

# CareerLens AI production deployment script (run on approved Ubuntu EC2 host).
# Prerequisites: Docker + Docker Compose plugin installed, .env populated with unique secrets.

if [[ ! -f ".env" ]]; then
  echo "ERROR: .env file is missing. Copy .env.example to .env and populate unique production secrets." >&2
  exit 1
fi

echo "==> Validating production Compose configuration..."
docker compose -f compose.prod.yaml config --quiet

echo "==> Building application images..."
docker compose -f compose.prod.yaml build

echo "==> Starting database, broker, and cache..."
docker compose -f compose.prod.yaml up -d mysql rabbitmq redis

echo "==> Waiting for MySQL healthcheck..."
until docker compose -f compose.prod.yaml exec -T mysql mysqladmin ping -h localhost --silent; do
  sleep 2
done

echo "==> Applying database migrations (single one-off step)..."
docker compose -f compose.prod.yaml run --rm backend alembic upgrade head

echo "==> Starting backend, worker, and frontend services..."
docker compose -f compose.prod.yaml up -d backend worker frontend

echo "==> Service status:"
docker compose -f compose.prod.yaml ps

echo "==> Smoke checking internal health endpoint..."
docker compose -f compose.prod.yaml exec -T backend python -c \
  "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health/db').read().decode())"

echo "==> Deployment complete."
