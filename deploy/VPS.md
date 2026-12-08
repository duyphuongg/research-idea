# Running on the VPS

Since 2026-12-08 the app runs on the Oracle A1 VPS (Ubuntu 24.04 arm64, see `../cloud_oracle/CLAUDE.md`).
The Mac no longer scans: only one machine may use the Etsy key, or both run out of quota.

- URL: https://207-211-166-68.sslip.io — user `radar`, password set at deploy time (Caddy basic auth).
  The IP is ephemeral: if it changes, update `/etc/caddy/Caddyfile`, `APP_URL`/`CORS_ORIGINS` in `backend/.env`.
- Code: `/home/ubuntu/pod-radar` (rsync of the repo, no `.git`). DB, logs, backups: `backend/data/`.
- Services (systemd, TZ Asia/Ho_Chi_Minh):
  - `pod-radar-api` — uvicorn on 127.0.0.1:8020
  - `pod-radar-ui` — `next start` on 127.0.0.1:3737
  - `pod-radar-scan.timer` → `pod-radar-scan.service` — scan + backup at 08:00 and 20:00; log `backend/data/logs/daily-scan.log`
  - `caddy` — HTTPS on 443 (Let's Encrypt), password, proxies to :3737. Ports 80/443 are open in both
    iptables and the OCI security list.

## Deploy a change (from the Mac)
```bash
rsync -az --delete --exclude .git --exclude node_modules --exclude .next --exclude .venv \
  --exclude backend/data --exclude backend/.env --exclude __pycache__ --exclude .claude \
  ./ ubuntu@207.211.166.68:pod-radar/
ssh ubuntu@207.211.166.68
cd pod-radar/backend && .venv/bin/alembic upgrade head      # only if there is a new migration
sudo systemctl restart pod-radar-api
cd ../frontend && npm ci && npx next build && sudo systemctl restart pod-radar-ui   # only if frontend changed
```
Backend deps changed: `cd backend && ~/.local/bin/uv pip install --python .venv/bin/python -e ".[dev]"`.

## Useful
- Scan now: `sudo systemctl start --no-block pod-radar-scan` (uses Etsy quota; the next scheduled scan may be partial).
- Next scan: `systemctl list-timers pod-radar-scan.timer`. Status: `systemctl status pod-radar-api pod-radar-ui caddy`.
- Change the password: `caddy hash-password`, paste into `/etc/caddy/Caddyfile`, `sudo systemctl reload caddy`.
