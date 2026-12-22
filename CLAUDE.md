# POD Trend Radar

Niche and best-seller research app for a TikTok Shop US print-on-demand seller (t-shirts, sweatshirts, hoodies).
Etsy-focused (Amazon was removed; `amazon_ranks` is kept as history only). The user reads Vietnamese: all UI copy,
Telegram messages and `backend/config/*.yaml` comments are Vietnamese; code, comments and docs are English.

## Layout
- `backend/` — FastAPI + SQLAlchemy 2 + Alembic, SQLite at `backend/data/radar.db` (real data, gitignored).
  - `app/analysis/` pure logic (scoring, signals, momentum, topics, IP check) — unit-tested without a DB.
  - `app/services/` DB queries + composition; `app/pipeline/` scans and jobs; `app/api/` routers; `app/notify/` Telegram.
  - `config/*.yaml` user-tunable thresholds (alerts incl. the Telegram on/off switch, listing signals, topics, Shopify, IP terms). Prefer adding a
    knob there over hard-coding a number.
  - `scripts/` entry points; systemd timers on the VPS run the daily scan (08:00/20:00), which also sends the morning brief.
  - NFL / sports-event features and the team/player IP lists were removed on 2026-12-03; don't bring them back.
- `frontend/` — Next.js 16 + React 19 + Tailwind 4. Read `frontend/AGENTS.md`: this Next version differs from what
  you know. Design system: tokens in `app/globals.css`, primitives in `components/ui/`, rationale in
  `docs/superpowers/specs/2026-12-10-ui-refresh-shell-design.md`.
- `docs/superpowers/specs/` — one design doc per feature (`YYYY-MM-DD-<topic>-design.md`), written before coding.

## Commands
- Tests: `cd backend && uv run pytest -q` (whole suite ~3s). Frontend: `cd frontend && npx tsc --noEmit -p . && npm run lint`.
- New migration: add a file under `backend/alembic/versions/` chained to the current head; `test_migrations.py`
  checks every model table exists after `upgrade head`.
- Preview a change on real data: use the `preview-on-db-copy` skill (never the live app).

## The live app — do not disturb
- The live app runs on the user's VPS, not on this Mac; `deploy/VPS.md` is the runbook. Systemd timers scan there on
  a schedule. This Mac's `backend/data/radar.db` stopped updating on 2026-12-08. Telegram (`backend/.env`) sends to
  the user's phone.
- Only one machine may use the Etsy key, so don't scan from this Mac (`make scan-now`, `make install-daily`,
  `make up CATCHUP_HOURS=N`): it uses up the VPS's quota.
- Never write to `backend/data/radar.db` directly, and never run `alembic upgrade` against it — copy it first
  (the preview skill does this). Applying migrations to the real DB is `make migrate`, only when the user asks.
- Never run `next build` / `npm run build` in `frontend/`: it overwrites `.next`, which the running :3737 server
  serves. `make up` rebuilds when sources changed.
- A PreToolUse hook (`.claude/hooks/guard-live.sh`) blocks these; don't work around it.
- Commit only when the user asks. Deploy only when the user asks: a push to `main` is a deploy, because the VPS rolls
  it out by itself, migrations included (`deploy/VPS.md`). `make migrate` and `make restart` affect only this Mac's
  copy.

## Conventions
- Match the surrounding code: dataclasses for pure results, `Literal` sort keys, small helpers over abstractions.
- Tests use in-memory SQLite fixtures from `backend/tests/conftest.py`; Telegram is stubbed automatically.
- Missing data shows as `—`, never 0. Estimates (views, revenue) are labelled as estimates.
