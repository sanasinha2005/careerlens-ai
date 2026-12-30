# Deployment Guide — CareerLens AI (AWS EC2)

> **Cost & Approval Gate:** Do **not** provision EC2, EBS, Elastic IP, or other AWS resources without first verifying remaining account credits, expiration date, regional pricing, billing alerts, and obtaining explicit owner approval. Stopping EC2 does not always stop all charges (EBS volumes, public IPv4 addresses, and snapshots may continue accruing cost).

## Architecture Summary

A single Ubuntu EC2 host runs all containers via `compose.prod.yaml`:

- **Private Docker network (`internal`)**: `mysql`, `rabbitmq`, `redis`, `backend`, `worker` (zero DB/broker/cache ports exposed publicly).
- **Public entrypoint**: `frontend` (Nginx serving the React production build and reverse-proxying `/api/v1/*` to `backend:8000`).
- **Persistent named volumes**: `mysql_data`, `rabbitmq_data`, `redis_data`, `uploads_data`, `model_cache`.

### Sizing Recommendation

- Start with **baseline mode** (`MATCHING_MODE=baseline`, TF-IDF + curated skills) for minimal memory footprint and fast cold starts.
- Full stack (MySQL + RabbitMQ + Redis + FastAPI + Celery + Nginx) may exceed 1 GiB RAM; benchmark locally first. A **4 GiB RAM** instance (e.g., `t3.medium` or `t4g.medium`) is a safer sizing candidate if credits cover it.
- Enable `requirements-ml.txt` + `MATCHING_MODE=hybrid` only after confirming sufficient RAM and disk space.

## Step-by-Step Deployment (After Approval)

1. **Launch approved Ubuntu EC2 instance** with an EBS volume (20–30 GB gp3 recommended) and security group allowing only:
   - `22/tcp` restricted to your IP address
   - `80/tcp` (HTTP / ACME challenge redirect)
   - `443/tcp` (HTTPS)
2. **Install Docker Engine & Compose plugin** on Ubuntu following official Docker documentation.
3. **Clone the repository** and create `.env` from `.env.example` with unique generated secrets:
   ```bash
   python3 -c "import secrets; print(secrets.token_urlsafe(48))"
   ```
   Set:
   - `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `RABBITMQ_DEFAULT_PASS`
   - `JWT_SECRET` (at least 32 unique random chars)
   - `CORS_ORIGINS=https://YOUR_DOMAIN`
   - `REFRESH_COOKIE_SECURE=true`
   - `ENABLE_DOCS=false`
   - `MATCHING_MODE=baseline`
4. **Configure HTTPS** using Certbot/Let's Encrypt and `infrastructure/nginx/nginx.ssl.conf.template` (set `PUBLIC_HTTP_PORT=127.0.0.1:8080` in `.env` when terminating TLS at host Nginx). Never expose real resume uploads or credentials over plain HTTP.
5. **Run deployment script**:
   ```bash
   chmod +x infrastructure/scripts/deploy.sh infrastructure/scripts/backup.sh
   ./infrastructure/scripts/deploy.sh
   ```
6. **Smoke test with synthetic data only**:
   - Visit `https://YOUR_DOMAIN`, register a test account, click **Load fictional sample data** or upload a synthetic PDF.
   - Confirm ports `3306`, `5672`, `15672`, `6379`, and `8000` are **not** reachable externally.
   - Restart the stack (`docker compose -f compose.prod.yaml restart`) and confirm data persists.
7. **Backup & Rollback**:
   - Run `./infrastructure/scripts/backup.sh` before applying future schema migrations.
   - Keep backups encrypted/access-restricted and test restores on a disposable database.
   - Roll back application code by checking out the previous commit/tag and running `docker compose -f compose.prod.yaml up -d --build backend worker frontend`.
8. **Cleanup (End of Demo)**:
   - Confirm whether data/backups should be preserved first.
   - Delete unused EBS volumes, snapshots, and public IPv4 allocations to avoid lingering charges.
