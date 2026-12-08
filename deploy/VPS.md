# Running on the VPS

Since 2026-12-08 the app runs on the Oracle A1 VPS (Ubuntu 24.04 arm64, see `../cloud_oracle/CLAUDE.md`).
The Mac no longer scans: only one machine may use the Etsy key, or both run out of quota.

- URL: https://207-211-166-68.sslip.io — user `radar`, password set at deploy time (Caddy basic auth).
  The IP is ephemeral: if it changes, update `/etc/caddy/Caddyfile`, `APP_URL`/`CORS_ORIGINS` in `backend/.env`.
- Code: `/home/ubuntu/pod-radar`, a git checkout of `main`. DB, logs, backups: `backend/data/`; VPS-only settings
  in `backend/.env`.
- Services (systemd, TZ Asia/Ho_Chi_Minh):
  - `pod-radar-api` — uvicorn on 127.0.0.1:8020
  - `pod-radar-ui` — `next start` on 127.0.0.1:3737
  - `pod-radar-scan.timer` → `pod-radar-scan.service` — scan + backup at 08:00 and 20:00; log `backend/data/logs/daily-scan.log`
  - `pod-radar-deploy.timer` → `deploy/auto-deploy.sh` — every 5 minutes, rolls out new commits on `main`
  - `caddy` — HTTPS on 443 (Let's Encrypt), password, proxies to :3737. Ports 80/443 are open in both
    iptables and the OCI security list.

## Deploy a change
Push to `main` from any machine; within ~5 minutes the VPS rolls it out (`deploy/auto-deploy.sh`): backend
install + tests, UI build into the idle dir (`.next-a` / `.next-b`; the served one keeps running), a backup and the
migration when one changed, unit files when `deploy/systemd` changed, then restarts. It waits while a scan runs
(shared lock `/run/lock/pod-radar.lock`). Any failure rolls the code back, and that commit is not retried until a
newer one is pushed. Log: `backend/data/logs/deploy.log`.
Don't edit code on the VPS: the next deploy resets it to `main`. Caddyfile changes are not applied automatically.

## Useful
- Scan now: `sudo systemctl start --no-block pod-radar-scan` (uses Etsy quota; the next scheduled scan may be partial).
- Next scan: `systemctl list-timers pod-radar-scan.timer`. Status: `systemctl status pod-radar-api pod-radar-ui caddy`.
- Change the password: `caddy hash-password`, paste into `/etc/caddy/Caddyfile`, `sudo systemctl reload caddy`.
