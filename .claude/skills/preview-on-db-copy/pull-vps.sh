#!/usr/bin/env bash
# Replace the preview DB copy with the newest backup from the VPS. Read-only on the VPS; never touches
# backend/data/radar.db. Run start.sh afterwards (without --fresh, which would re-copy this Mac's old DB).
# Env overrides: POD_RADAR_SSH (ssh target or ~/.ssh/config alias), PREVIEW_DIR, API_PORT (8091).
set -euo pipefail

HOST=${POD_RADAR_SSH:-ubuntu@207-211-166-68.sslip.io}
REMOTE=/home/ubuntu/pod-radar/backend/data/backups
TMP=${TMPDIR:-/tmp}
DIR=${PREVIEW_DIR:-${TMP%/}/pod-trend-preview}
DIR=${DIR%/}
API_PORT=${API_PORT:-8091}
DB="$DIR/radar-copy.db"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15)

if lsof -ti tcp:"$API_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "The preview API is running on :$API_PORT; run stop.sh first." >&2
  exit 1
fi

name=$("${SSH[@]}" "$HOST" "ls -1 $REMOTE" | grep -E '^radar-[0-9]{4}-[0-9]{2}-[0-9]{2}\.db\.gz$' | sort | tail -n 1) || {
  echo "Could not list backups on $HOST. Set POD_RADAR_SSH to an ssh target that works." >&2
  exit 1
}

mkdir -p "$DIR"
new="$DB.new"
trap 'rm -f "$new" "$new-wal" "$new-shm"' EXIT
"${SSH[@]}" "$HOST" "cat $REMOTE/$name" | gunzip > "$new"
[ "$(sqlite3 "$new" 'pragma quick_check;')" = ok ] || { echo "$name is damaged; kept the old copy." >&2; exit 1; }
rm -f "$DB-wal" "$DB-shm"  # they belong to the copy being replaced
mv "$new" "$DB"
echo "Pulled $name -> $DB"
