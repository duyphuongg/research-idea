#!/usr/bin/env bash
# Roll out new commits on origin/main. Run every 5 minutes on the VPS by pod-radar-deploy.timer (as ubuntu).
#
# Order: everything that can fail runs before the live app is touched — install, backend tests, UI build into the
# idle dist dir (the served one keeps running). Then: DB backup + migration (only when a migration changed), unit
# files, API restart, switch the UI to the new build. Any failure rolls the code back and marks the commit FAILED,
# so it is not retried until a newer commit lands. Log: backend/data/logs/deploy.log (only runs that deploy).
set -uo pipefail

ROOT=/home/ubuntu/pod-radar
STATE="$ROOT/deploy.env"  # NEXT_DIST_DIR = UI build being served (read by pod-radar-ui), FAILED = last failed commit
LOG="$ROOT/backend/data/logs/deploy.log"
UV=/home/ubuntu/.local/bin/uv

get() { sed -n "s/^$1=//p" "$STATE" 2>/dev/null; }
set_state() {
  touch "$STATE"
  grep -v "^$1=" "$STATE" > "$STATE.tmp" || true
  [ -n "$2" ] && echo "$1=$2" >> "$STATE.tmp"
  mv "$STATE.tmp" "$STATE"
}
log() { echo "[$(date '+%F %T')] $*"; }

main() {
  cd "$ROOT" || exit 1
  exec 9>/run/lock/pod-radar.lock
  flock -n 9 || exit 0  # a scheduled scan (or another deploy) holds it: try again next time

  git fetch -q origin main || exit 0
  local old new
  old=$(git rev-parse HEAD)
  new=$(git rev-parse origin/main)
  [ "$new" = "$old" ] && exit 0
  [ "$new" = "$(get FAILED)" ] && exit 0
  local running
  running=$(sqlite3 "file:backend/data/radar.db?mode=ro" \
    "select count(*) from scan_runs where status = 'running' and started_at >= datetime('now', '-3 hours')" 2>/dev/null)
  [ "${running:-0}" = 0 ] || exit 0  # a scan started from the app is running; a restart would kill it

  exec >>"$LOG" 2>&1
  log "deploy ${old:0:7} -> ${new:0:7}: $(git log -1 --format=%s "$new")"
  local changed
  changed=$(git diff --name-only "$old" "$new")
  has() { grep -q "$1" <<<"$changed"; }
  fail() {
    log "FAILED at $1; code back at ${old:0:7}"
    git reset -q --hard "$old"
    (cd backend && $UV pip install -q --python .venv/bin/python -e ".[dev]")
    set_state FAILED "$new"
    exit 1
  }

  git reset -q --hard "$new" || fail "git reset"
  if has '^backend/'; then
    (cd backend && $UV pip install -q --python .venv/bin/python -e ".[dev]") || fail "backend install"
    (cd backend && .venv/bin/pytest -q -x -p no:cacheprovider > /tmp/pod-radar-tests.log 2>&1) \
      || { tail -n 30 /tmp/pod-radar-tests.log; fail "backend tests"; }
  fi

  local cur="" next=""
  if has '^frontend/'; then
    if has '^frontend/package'; then
      (cd frontend && npm ci --no-audit --no-fund --loglevel=error) || fail "npm ci"
    fi
    cur=$(get NEXT_DIST_DIR); cur=${cur:-.next}
    next=.next-a; [ "$cur" = .next-a ] && next=.next-b
    rm -rf "frontend/$next"
    (cd frontend && NEXT_DIST_DIR=$next BACKEND_URL=http://127.0.0.1:8020 npx next build > /tmp/pod-radar-ui.log 2>&1) \
      || { tail -n 30 /tmp/pod-radar-ui.log; rm -rf "frontend/$next"; fail "UI build"; }
    git checkout -q -- frontend/tsconfig.json 2>/dev/null  # the build adds its dist dir to "include"
  fi

  if has '^backend/alembic/versions/'; then
    (cd backend && .venv/bin/python scripts/daily_scan.py --backup-only) || fail "backup before migration"
    (cd backend && .venv/bin/alembic upgrade head) || fail "migration (backup in backend/data/backups)"
  fi
  if has '^deploy/systemd/'; then
    sudo cp deploy/systemd/pod-radar-* /etc/systemd/system/ && sudo systemctl daemon-reload || fail "unit files"
  fi
  if has '^backend/' || has '^deploy/systemd/'; then
    sudo systemctl restart pod-radar-api
  fi
  if [ -n "$next" ]; then
    set_state NEXT_DIST_DIR "$next"
    sudo systemctl restart pod-radar-ui
    [ "$cur" = .next ] && rm -rf frontend/.next  # the first, pre-auto-deploy build
  fi
  set_state FAILED ""

  sleep 5
  local api ui
  api=$(curl -s -o /dev/null -w '%{http_code}' -m 30 http://127.0.0.1:8020/api/ping)
  ui=$(curl -s -o /dev/null -w '%{http_code}' -m 60 http://127.0.0.1:3737/)
  curl -s -o /dev/null -m 120 http://127.0.0.1:8020/api/calendar  # warm the per-scan caches
  log "done ${new:0:7} (api $api, ui $ui)"
}

main "$@"  # in a function: `git reset` may rewrite this file while it runs
exit
