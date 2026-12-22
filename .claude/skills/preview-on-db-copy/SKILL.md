---
name: preview-on-db-copy
description: Run the working tree (backend + Next dev UI) against a fresh copy of the real radar.db on ports 8091/3091, to check a change on real data in the browser or to run analysis scripts on real data — without touching the live app (:3737/:8020), the real DB, Telegram or Etsy. Use before reporting UI work done, when comparing old vs new scoring on real data, or when the user asks to preview/try a change.
---

# Preview on a DB copy

Preview here, not on the live app or on `backend/data/radar.db` directly. The live app runs on the VPS
(`deploy/VPS.md`), and this Mac's `radar.db` stopped updating on 2026-12-08. For current data, run `pull-vps.sh` first.

## Start
```bash
.claude/skills/preview-on-db-copy/pull-vps.sh       # replaces the copy with the newest VPS backup (stop the preview first)
.claude/skills/preview-on-db-copy/start.sh          # reuses an existing copy
.claude/skills/preview-on-db-copy/start.sh --fresh  # re-copies this Mac's radar.db (data up to 2026-12-08)
```
`pull-vps.sh` connects to `POD_RADAR_SSH` (an ssh target or `~/.ssh/config` alias; default `ubuntu@` the VPS address).
Without an existing copy, `start.sh` copies this Mac's DB with `sqlite3 .backup` into `$TMPDIR/pod-trend-preview/radar-copy.db`, runs `alembic upgrade head` on the
copy, and starts the API on :8091 and `next dev` on :3091 (Telegram and Etsy keys blanked, scheduler off). The backend
has no `--reload`: rerun `start.sh` after backend changes. The frontend hot-reloads.

## Check
- Open `http://localhost:3091/<page>` with the chrome-devtools MCP tools; screenshot desktop (1440×900) and mobile
  (`emulate` viewport `390x844x2,mobile,touch`). Check for horizontal overflow with
  `document.documentElement.scrollWidth`.
- The first load of a page compiles (can take a minute after other dev servers or a cold cache); warm it with
  `curl -s -m 120 -o /dev/null localhost:3091/<page>` before screenshotting. If a screenshot is blank, take it again.
- `start.sh` writes its own output to `$TMPDIR/pod-trend-preview/start.log` and prints it at the end, so piping it
  is safe.
- API directly: `curl -s localhost:8091/api/...`.
- Scripts on real data: `DATABASE_URL=sqlite:///$TMPDIR/pod-trend-preview/radar-copy.db uv run python <script>`
  from `backend/` (put scripts in the scratchpad, not the repo). Stored derived columns (e.g. new signal fields) stay
  empty until a scan runs; backfill them on the copy only.

## Stop
```bash
.claude/skills/preview-on-db-copy/stop.sh
```
Always stop the servers when done. Report what you checked and on which data date; say plainly that the live app and
real DB were not changed.
