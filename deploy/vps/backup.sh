#!/usr/bin/env bash
# Dari backup: database (pg_dump custom format) + uploaded media. Keeps 14 days.
#   dari-backup <compose-project> <base-dir>      e.g. dari-backup dari-prod /opt/dari-prod
# Restore (into a stopped API):
#   docker exec -i <project>-postgres-1 pg_restore -U dari -d dari --clean --if-exists < db-XXXX.dump
#   docker run --rm -v <project>_uploads:/data -v "$PWD":/b alpine tar -xzf /b/uploads-XXXX.tgz -C /data
set -euo pipefail
PROJECT=${1:-dari}
BASE=${2:-/opt/dari}
DIR="$BASE/backups"
STAMP=$(date +%Y%m%d-%H%M)
mkdir -p "$DIR" && chmod 700 "$DIR"

docker exec "$PROJECT-postgres-1" pg_dump -U dari -Fc dari > "$DIR/db-$STAMP.dump.part"
mv "$DIR/db-$STAMP.dump.part" "$DIR/db-$STAMP.dump"
docker run --rm -v "${PROJECT}_uploads:/data:ro" -v "$DIR:/b" alpine tar -czf "/b/uploads-$STAMP.tgz" -C /data .

find "$DIR" -name 'db-*.dump' -mtime +14 -delete
find "$DIR" -name 'uploads-*.tgz' -mtime +14 -delete
echo "$(date -Is) backup ok: $(du -h "$DIR/db-$STAMP.dump" | cut -f1) db, $(du -h "$DIR/uploads-$STAMP.tgz" | cut -f1) media"
