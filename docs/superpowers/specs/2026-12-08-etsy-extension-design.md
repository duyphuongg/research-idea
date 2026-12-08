# Etsy browser extension — design

Date: 2026-12-08. Status: approved in brainstorming, not implemented.

Goal: while browsing etsy.com, see the Radar's numbers on every listing card, open a panel with history for a
listing or shop, highlight listings that match the user's conditions, and add listings/shops to the Radar's daily
tracking with one click. Single user (the owner); no accounts, licences or payments.

## Background: how a comparable extension works

A static analysis of an existing Etsy research extension (MV3, Vite/React bundle) showed it is only a UI layer.
Every number it shows (views, average daily views, "N+ sold", favorites, tags, categories, creation date) comes
from its own backend, called with a bearer licence. Its sales figures are labelled "estimated" and appear to come
from daily snapshots of shop sales, because Etsy's Open API v3 has no per-listing sold count. It also reads
badges (Bestseller, Popular now, Etsy's Pick, free shipping, low stock) from the page DOM.

The Radar already has that backend: Etsy Open API v3 connector, daily product and shop snapshots, daily-tracked
listings (`listing_signals`), watched shops (`Shop.watched_at`), and Etsy quota tracking (`x-remaining-today`,
`quota_reserve`). This feature adds a small API for the extension and the extension itself. No code or branding
is copied from the other extension.

## Shape

```
etsy.com page ── content script (reads listing ids from the DOM) ──► extension service worker
                                                                       │ cache 6 h in chrome.storage.local
                                                                       ▼ HTTP Basic auth (Caddy user)
                                        https://<vps>/api/ext/...  (Caddy → Next rewrite → FastAPI :8020)
                                                                       │
                                              Radar DB (snapshots) + Etsy API for listings not in the DB
```

- Code lives in this repo:
  - `extension/` holds the extension.
  - `backend/app/api/ext.py` and `backend/app/services/ext.py` hold the API.
  - The new table and its migration go in `backend/app/models.py` and `backend/alembic/versions/`.
- `deploy/auto-deploy.sh` ignores `extension/`. Backend changes deploy as usual on push to `main`, which
  happens only when the user asks.
- All network calls go through the service worker. The content script never sees the password.
- The service worker uses MV3 `host_permissions` for the Radar origin, so CORS settings do not change.

## Backend API (`/api/ext`)

All routes sit behind the existing Caddy basic auth. Missing values are `null` (the UI shows `—`), never 0.

| Route | Returns / does |
| --- | --- |
| `GET /api/ext/listings?ids=1,2,…` (≤100 ids) | Per id: `listing_id`, `title`, `price`, `currency`, `views`, `favorites`, `age_days`, `views_per_day` (views / age), `d1_views`, `d7_views`, `d1_favorites`, `d7_favorites` (from snapshots, null without history), `tags`, `shop` {`id`, `name`, `sold_count`, `sold_per_day_7d` (estimate, from shop snapshots)}, `tracked`, `source` (`db` / `cache` / `live`), `updated_at`. Plus top-level `quota_low` and `live_error` (message when the live Etsy call failed; the ids it covered come back with `source: null`). |
| `GET /api/ext/listings/{id}/history` | Daily `{date, views, favorites}` from `product_snapshots` (empty when not tracked). |
| `GET /api/ext/shops/by-name/{name}` | Shop info and daily `sold_count` history. Unknown shops are looked up live (`/shops?shop_name=`), with the same cache and quota rules. |
| `POST /api/ext/track/listings/{id}` / `DELETE …` | Start / stop daily tracking of a listing. |
| `POST /api/ext/track/shops/{id}` / `DELETE …` | Sets / clears `Shop.watched_at` (existing mechanism). |
| `GET /api/ext/tracked?limit=10` | Most recently tracked listings, for the popup. |
| `GET /api/ext/status` | `{ok, remaining_today, quota_low}` for the popup and the Options "test connection" button. |

### Lookup order for `listings`
1. Ids present in `products` (source `etsy`) are answered from the DB and their latest snapshots.
2. The rest are looked up in `ext_listing_cache`, which holds the raw listing JSON with `Shop` included, if the
   entry is under 6 hours old.
3. The rest are fetched live: one `GET /listings/batch?listing_ids=…&includes=Shop,Images` per 100 ids,
   through the existing `request_with_retry` / `RateLimiter`. Results are written to `ext_listing_cache`.
   Ids Etsy does not return come back with `source: null` and every metric null.
4. Live lookups are **not** written to `products` or snapshots unless the listing is tracked. This keeps the
   research data limited to the scans' POD scope.

### Quota guard
- The API process keeps the last `x-remaining-today` it saw on the app state. Scans run in a separate process,
  so this value is only refreshed by the API's own Etsy calls. At startup it is unknown, and the first live call
  is allowed; Etsy's header then reflects the quota the scans have used too.
- When it is below `quota_reserve` (`config/listing_signals.yaml`, currently 800), step 3 is skipped and
  `quota_low: true` is returned. The scans always come first.

### Tracking
- New table `ext_tracked_listings(product_id PK → products.id, added_at)`.
- `POST track/listings/{id}` fetches the listing if needed and upserts it with the existing `_to_product` /
  `upsert_product`, which apply the US shop, USD and apparel rules.
  - If `_to_product` rejects the listing, the call returns 422 with a Vietnamese message: the listing is outside
    the Radar's scope (US POD apparel). The extension shows that message.
  - Otherwise it inserts the row and writes today's snapshot.
- `tracked_listing_ids()` in `pipeline/listing_signals.py` also returns these ids, and they are excluded from the
  cold-listing pruning. The 08:00 / 20:00 scans then refresh them like listing signals.
- Shops reuse `Shop.watched_at` and `refresh_watched_shops`. Tracking an unknown shop upserts it first, using the
  US-only `shop_info_from_payload`, with the same 422 rule.

## Extension (`extension/`)

WXT + React 19 + TypeScript, Manifest V3. Runs on `https://www.etsy.com/*`. Permissions: `storage`, plus the
Radar origin in `host_permissions`. All UI text is Vietnamese.

| Unit | Responsibility |
| --- | --- |
| `lib/etsy-dom.ts` | Every DOM selector, in one place: find listing cards and ids, detect the page kind (search, listing, shop), read badges (Bestseller, Popular now, Etsy's Pick, free shipping), read the listing's image URLs. Each reader returns null on failure and never throws. |
| `lib/api.ts` | Typed client for `/api/ext`, used only by the service worker. |
| `background.ts` | Message router: batches id requests (300 ms window, ≤100 ids), keeps a 6 h cache in `chrome.storage.local`, adds the Basic auth header, maps errors to `{kind: "auth" \| "offline" \| "quota" \| "scope" \| "error"}`. |
| `lib/highlight.ts` | Pure rule evaluation: a rule set is `{name, color, enabled, conditions: [{metric, op: ">" \| "<", value}]}`, with conditions joined by AND. Metrics: `views_per_day`, `favorites`, `age_days`, `d7_views`, `d7_favorites`, `shop_sold_per_day_7d`. |
| `lib/format.ts` | Number formatting (`12.3k`), `—` for null, "ước tính" labels. |
| `entrypoints/etsy.content/` | A `MutationObserver` finds cards. Each card gets a stats bar in a Shadow DOM root, applies highlight rules, and opens the panel on click. |
| Panel (content UI, Shadow DOM) | **Listing page:** full numbers; views and favorites chart (`recharts`); 13 tags with click-to-copy and "Copy tất cả"; badges; Theo dõi / Bỏ theo dõi; Tải ảnh (.zip, `jszip`); link to the Radar. **Shop page:** sold count, estimated sold/day over 7 days, sold-count chart, Theo dõi shop. Collapses to an edge tab, and remembers that state. |
| `entrypoints/popup/` | On/off switch, connection state, Etsy quota left, last 10 tracked listings. |
| `entrypoints/options/` | Radar URL, user, password, "Kiểm tra kết nối" (`/api/ext/status`), card/panel toggles, highlight rule editor, clear cache. |

Default highlight rule sets:
- "Mới & nóng": `age_days < 30` AND `views_per_day > 30`.
- "Shop bán chạy": `shop_sold_per_day_7d > 20`.

### Card stats bar
`👁 12.3k · 85/ngày · ❤ 340 · 🕒 23 ngày · Δ7n +1.2k`, and a second line `🏪 ~14 bán/ngày (ước tính)` when known.
A green dot marks a tracked listing. Matching highlight rules add a coloured border and the rule's name.

## Errors

| Case | Shown |
| --- | --- |
| 401 from Caddy | "⚠ Chưa kết nối Radar" on cards and panel, with a link to Options. |
| Network down | Last cached data with its time ("cập nhật 3 giờ trước"). |
| `quota_low` | Only DB/cached data, with the note "Hết quota Etsy hôm nay". |
| 422 on track | The API's message. |
| DOM changed | Readers return null and the cards are simply not decorated. The Etsy page itself never breaks. |

## Testing

- **Backend (pytest, in-memory SQLite from `conftest.py`, Etsy client stubbed):**
  - listings answered from the DB, from the cache, live, and a mix of the three;
  - cache expiry;
  - `quota_low` skips live calls;
  - track and untrack for listings and shops, including the 422 out-of-scope case;
  - `tracked_listing_ids()` includes extension-tracked ids and pruning does not drop them;
  - the migration creates `ext_tracked_listings` and `ext_listing_cache` (`test_migrations.py`).
- **Extension (Vitest):**
  - `highlight.ts`, `format.ts` and the batching logic;
  - `etsy-dom.ts` against saved HTML fixtures of a search page, a listing page and a shop page.
- **Manual:** load the unpacked build in Chrome (via chrome-devtools) on a search page, a listing page and a shop
  page, against a local backend that uses a copy of the DB (`preview-on-db-copy`).

## Out of scope (v1)

- Accounts, multiple users, licences.
- Per-listing sold counts, since Etsy has no such data.
- Crowd-sourced badge upload.
- Etsy search-suggestion tag checks.
- CSV export.
- Firefox build.
