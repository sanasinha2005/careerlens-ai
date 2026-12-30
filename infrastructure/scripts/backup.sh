#!/usr/bin/env bash
set -euo pipefail

# Creates a private timestamped backup of the CareerLens MySQL database and uploads volume.
BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

echo "==> Backing up MySQL database..."
docker compose -f compose.prod.yaml exec -T mysql sh -c \
  'exec mysqldump -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" --single-transaction --routines "$MYSQL_DATABASE"' \
  | gzip > "$BACKUP_DIR/careerlens_db_${TIMESTAMP}.sql.gz"

echo "==> Backing up uploaded resume volume..."
docker compose -f compose.prod.yaml run --rm -T --entrypoint sh backend -c \
  'tar -czf - -C /data/uploads .' > "$BACKUP_DIR/careerlens_uploads_${TIMESTAMP}.tar.gz"

echo "==> Backups saved under $BACKUP_DIR:"
ls -lh "$BACKUP_DIR"/*"$TIMESTAMP"*
