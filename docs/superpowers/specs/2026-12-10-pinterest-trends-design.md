# Pinterest Trends source — design (2026-12-10)

## Why
podtrends.io shows "Pinterest Trending Keywords": US Pinterest search terms with month/year growth and a lifecycle.
Pinterest search leads purchase intent for gifts and seasonal designs by weeks, a signal we don't have (Google
Suggest / Daily Trends only). The user chose both uses: Pinterest feeds the keyword score, and a tab lists what is
rising on Pinterest.

Redbubble (podtrends' other new menu) is out of scope: Cloudflare blocks it from the VPS and from the home IP, and
its "Trending" list is mostly IP (GTA 6, Harry Styles, Star Wars).

## Source
`trends.pinterest.com` (public site, no login; checked from the VPS 2026-12-10). Not an official API: it may change
or block. The official Pinterest API v5 trends endpoint (needs a Business account and app approval) is the fallback,
not built now.

- `GET /latest_available_date/` → `{"date": "2026-12-06"}` (weekly data).
- `GET /top_trends_filtered/?country=US&endDate=<date>&lookbackWindow=2&rankingMethod=3&trendsPreset=<p>&numTermsToReturn=100`
  → `{"values": [{term, normalizedCount, searchCount, wow_change{value}, mom_change{value}, yoy_change{value},
  seasonality_score, ...}]}`; a term in several presets has the same numbers in each. `numTermsToReturn` max 100 (200 returns `{}`). Change values are ratios
  (8 = +800%); 100.01 is Pinterest's cap (shown as ">10,000%").
- Presets used (all four, deduped by term, ~300 terms/day): 1 top monthly, 2 top yearly, 3 growing yearly
  (new terms), 4 growing monthly (seasonal). `rankingMethod` does not change results; interest filters found so
  far don't work, so they are not used.

## Fetch
New connector `pinterest_trends` (`app/connectors/pinterest_trends.py`, kind `trend`, like `google_daily`):
5 requests per run (date + 4 presets), browser User-Agent, `request_with_retry`, in every scan (10 requests a day;
connectors have no DB access, and re-reading the same week just rewrites the same values). No Etsy quota. Settings in `config/pinterest.yaml` (Vietnamese comments): `enabled`, `presets`, stage thresholds.

## Filter (fit for apparel)
Fit is the existing per-keyword flag `Keyword.is_pod_relevant` (set by `is_pod_relevant(origin="discovered")`,
re-evaluated by rescore), shared by every source. Pinterest brings non-apparel searches, so the general blocklist in
`config/pod_filter.yaml` gains whole-word terms that are never an apparel design from any source: nails,
nail art, nail ideas, hairstyles, makeup, recipe(s), wallpaper, diy, crafts, preschool, toddler activities, tattoo,
crochet pattern, decor ideas (Vietnamese comment, date). Words that also name shirts ("outfit" in "matching
christmas outfit", "cake", "dinner", "hair") are left out on purpose. All terms are stored; unfit ones are hidden
by the tab's "Chỉ hợp làm áo" toggle (on by default) and by the existing `pod_only` keyword lists, as for Google
terms today. IP terms are labelled 🔴 by the existing IP check, not hidden.

## Store and score
`trend_signals` with `source="pinterest"`, `date` = the scan date (so the 7-day "active" window of scoring works
while Pinterest's weekly data lags a few days), metrics: `wow`, `mom`, `yoy` (ratios as given) and `lag_days`
(scan date − Pinterest's data date; the tab shows "week ending <date − lag>"). Keywords created with origin
`discovered`. Pinterest gives no comparable volume (`normalizedCount` is relative to each response: the top term of
a 100-term call scores 1–6), so its month change stands in for both: `scoring.PRIMARY_METRICS["pinterest"] = "mom"`
(demand rank among Pinterest terms) and a new `scoring.DIRECT_GROWTH = {"pinterest": "mom"}` takes the growth from
that metric's latest value instead of comparing the series. Pinterest then joins demand, momentum and the
multi-source convergence bonus like the other sources.

## Lifecycle (pure function, thresholds in config)
`pinterest_stage(wow, mom, yoy)`:
- `emerging` "Mới nổi": yoy ≥ 10 (≥ +1,000%: barely existed a year ago)
- `rising` "Đang tăng": mom ≥ 0.2 and wow ≥ 0
- `peak` "Đỉnh": mom ≥ 0.2 and wow < 0
- `cooling` "Giảm": mom < 0
- otherwise `stable` "Ổn định"; a missing value → "—"

## UI
Trends page (Từ khóa) gets a tab "Pinterest đang tăng", fed by `GET /api/trends/pinterest`
(`stage`, `fit_only=true`, `sort=mom|yoy`, `limit`), declared before `/trends/{keyword_id}`:
- Rows: term, % month, % year, stage badge, 🔴 IP label, "Nghiên cứu" → `/tools?tool=research&tag=<term>`.
- Filters: stage chips, "Chỉ hợp làm áo" (on by default), sort.
- Header line: "Pinterest Mỹ · tuần kết thúc 06/12 · lấy lúc …". Missing data shows "—"; no data yet or the last
  fetch failed → an empty state saying when it last worked and why.
- Glossary entries for the stages (Hint).

## Errors
Network/format errors → the scan run for `pinterest_trends` is `failed` with the reason; other sources are
unaffected; the tab keeps showing the last stored week.

## Tests
- Connector fetch (respx) + normalize from a saved real payload (fixture): metrics, dedupe across presets,
  lag_days, a failed preset → partial errors.
- Scoring: a Pinterest-only keyword gets demand and growth from `mom`; mom > 0.2 counts as a rising source.
- The extended blocklist keeps "christmas sweatshirt", drops "christmas nails" (rescore flips existing keywords).
- `pinterest_stage` table of cases.
- API: filters, fit_only, empty state.

## Revision after the first real run (2026-12-10)

The four country-wide lists returned 299 distinct terms; only 19 passed the apparel filter and most of those were
outfits, food or greeting images. The lists alone are not worth a tab, so (user's choice) the main input became a
**lookup of our own keywords**:

- `app/pipeline/pinterest_lookup.py`, a scan job (`pinterest_lookup`, toggled like the other sources): active
  Watchlist keywords first, then the best-scored apparel keywords, up to `lookup_limit` (300) per scan.
  `GET /metrics/?terms=<20 comma-separated>&country=US&end_date=<latest>&days=90&aggregation=2` → `growth_rates`
  (wow/mom/yoy). ~15 requests a scan at 1 request/second.
- Stored as `source="pinterest"` like the lists (wow/mom/yoy/lag_days). A term Pinterest does not know gets a
  `lookup_miss` row and is asked again after 7 days; known terms are refreshed every 3 days. On real data 38 of
  300 terms had numbers.
- The lists stay as a discovery input; blocklist gained dress, dessert, appetizer, side dish, image, background,
  aesthetic, good morning.
- Scoring: Pinterest `mom` is a growth signal only. It counts toward demand only when Pinterest is a keyword's
  only source (a ratio is not volume).
- The tab is "Trên Pinterest" and shows each keyword's latest read of the last 7 days (lists + lookups).

## Out of scope
Pinterest pin/board scraping, interest-category filters, Redbubble, the official Pinterest API.
