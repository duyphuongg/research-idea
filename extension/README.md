# POD Radar cho Etsy (browser extension)

Shows the Radar's numbers on etsy.com: a stats bar on every listing card, a side panel with history on listing and
shop pages, highlight rules, one-click tracking (the 08:00 / 20:00 scans then refresh the listing or shop).

## Build and install
    cd extension
    npm install
    npm test              # unit tests (Vitest)
    npx wxt build         # → .output/chrome-mv3
Chrome → chrome://extensions → Developer mode → Load unpacked → `extension/.output/chrome-mv3`.
Then open the extension's Options and set the Radar URL, user `radar`, and the Caddy password.

`npx wxt` runs a dev build with auto-reload. Node 22 or newer is needed (Vitest).

## How it works
- All requests go through the background service worker to `/api/ext/*` (backend/app/api/ext.py), with HTTP Basic
  auth for the VPS's Caddy. Results are cached 6 h in `chrome.storage.local`.
- The backend answers from the Radar DB first, then from its own 6 h cache, then live from Etsy (stops when the
  daily quota is below `quota_reserve`).
- Etsy DOM selectors are all in `lib/etsy-dom.ts`; when Etsy changes its pages, fix them there and recapture the
  fixtures in `tests/fixtures/`.
- Per-listing sales are not available from Etsy; shop sales per day are estimates from daily shop snapshots.
