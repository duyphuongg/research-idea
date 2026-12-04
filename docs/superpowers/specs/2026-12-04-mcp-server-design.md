# MCP server (phase 6) — design

Date: 2026-12-04. **Status: deferred** (the user, 04/12: "mcp cũng để sau"). Nothing implemented yet. Plan: `docs/superpowers/plans/2026-12-03-podtrends-parity-plan.md` §Giai đoạn 6.

Goal: let Claude Code / Claude desktop answer questions about the app's data in plain words ("which niches for
Christmas are rising with little competition?", "which Etsy shops launched many designs this week?", "is this tag
set any good?"). Read-only. No call quota (runs on the user's machine).

## Shape

- `backend/app/mcp_server.py`, a stdio MCP server built with the `mcp` SDK 2.x (`mcp.server.mcpserver.MCPServer`),
  installed through the optional extra `mcp` (`pip install -e ".[dev,mcp]"`, now in `make install`).
- **It calls the app's HTTP API** (`RADAR_API_URL`, default `http://localhost:8020`). It does not open the DB.
  - It reuses every query and the IP labels as they are.
  - There is no second SQLite writer or reader to lock against the scans.
  - When the app moves to the user's VPS, pointing `RADAR_API_URL` at it (over Tailscale) is the only change.
- Every tool is marked `read_only_hint=True`. It only calls GET endpoints, plus two POSTs that compute without
  writing: `/api/tools/tag-score` and `/api/ip/check`. Nothing adds shops, competitors, seeds, work items or tag sets.
- **Errors:**
  - API not reachable: the tool fails with a short message saying the app is not running at `RADAR_API_URL`
    (`make up`).
  - A 404: the API's own `detail` message.
- **Output:** the API's JSON, trimmed to the fields a model needs:
  - image URLs and raw ids that only the UI uses are dropped;
  - lists are capped by a `limit` argument with small defaults (20), so answers stay within context.

## Tools

| Tool | API | Arguments |
| --- | --- | --- |
| `rising_keywords` | GET /api/trends | sort (score / opportunity), source, limit |
| `keyword_detail` | GET /api/trends/{id} | keyword_id |
| `rising_niches` | GET /api/topics | sort (score / growth / new), new_only, hide_ip, limit |
| `niche_detail` | GET /api/topics/{key} | key |
| `niche_report` | GET /api/niche | keyword, product_type |
| `etsy_rising_listings` | GET /api/signals | status, sort, keyword, max_age, limit |
| `hot_tags` | GET /api/signals/hot-tags | limit |
| `etsy_shops` | GET /api/shops | q, sort, min_sales, watched, limit |
| `etsy_shop_detail` | GET /api/shops/{id} | shop_id |
| `shopify_competitors` | GET /api/competitors | — |
| `competitor_products` | GET /api/competitors/{domain}/products | domain, new_only, limit |
| `best_sellers` | GET /api/products | source, type, max_age, limit |
| `seasonal_calendar` | GET /api/calendar | days |
| `score_tags` | POST /api/tools/tag-score | tags |
| `research_tag` | GET /api/tools/tag | tag |
| `check_brand_risk` | POST /api/ip/check | texts |
| `my_work` | GET /api/work | status |
| `watchlist` | GET /api/watchlist | — |

Meta ads (adspy) tools wait for phase 4.

## Use

- Register with Claude Code:
  ```
  claude mcp add pod-radar -- <repo>/backend/.venv/bin/python -m app.mcp_server
  ```
  The server is run from `backend/`.
- The README / HUONG-DAN shows the command and three example questions.

## Tests

`tests/test_mcp_server.py`:
- The tools are called through `MCPServer.call_tool`, against the real FastAPI app on the in-memory DB fixtures (an
  `httpx` client on the ASGI app, injected in place of the network client).
- Tests check the tool list (names, all read-only), a few tools end to end, trimming, the 404 message and the
  "app not running" message.
