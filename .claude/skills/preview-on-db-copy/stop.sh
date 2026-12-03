#!/usr/bin/env bash
# Stop the preview servers started by start.sh (the DB copy is kept for the next run).
API_PORT=${API_PORT:-8091}
UI_PORT=${UI_PORT:-3091}
for port in "$API_PORT" "$UI_PORT"; do
  pids=$(lsof -ti tcp:"$port" 2>/dev/null)
  [ -n "$pids" ] && kill $pids && echo "Stopped :$port"
done
# `next dev` leaves route types in frontend/.next/dev; when a page is later deleted they break the type check of
# the production build that `make up` runs, so drop them with the dev server.
for _ in $(seq 1 20); do  # wait (≤ 10s) for the servers to exit, or they keep writing into .next/dev
  lsof -ti tcp:"$API_PORT" tcp:"$UI_PORT" >/dev/null 2>&1 || break
  sleep 0.5
done
rm -rf "$(cd "$(dirname "$0")/../../.." && pwd)/frontend/.next/dev"
exit 0
