# Shop discovery coverage (2026-12-17)

## Why
Re-comparing with podtrends on 2026-12-17: we hold 258 of their 512 apparel signals (50%). Of the 254 missing:

- 106 are from non-US shops: out of scope by design (US shops, USD prices only).
- 98 are from 55 US shops the app never met. They are not small (median ~18 orders/day; ~35 of them out-sell
  our rank-1,500 discovery shop at 12.9/day).
- 22 are older than `max_age_days` (45): out of scope by design.
- 18 are from known shops ranked 1,500–3,800 by sales, outside `shop_discovery_top`.
- 10 are from shops already read each scan.

Root cause of the biggest gap: a shop only becomes known when one of its listings shows up in a newest-first
keyword search, i.e. when it happens to list during a scan. Big shops that list rarely are never met.

Etsy quota is the constraint: two scans a day use ~4,400 of the 5,000 daily requests (588 left on 2026-12-17),
mostly 1,500 shop reads per scan.

## Design
1. **Meet shops through relevance search.** For each configured query, one page of
   `/listings/active?sort_on=score&shop_location=United States` (`new_shop_search_pages`). Shop ids not in
   `shops` (up to `new_shops_per_scan` = 50 at first, to keep quota headroom) are fetched with `get_shop`, stored with a snapshot when US-based,
   and read for new listings in the same scan. From then on they rank by sales like any known shop.
   Cost: ~23 searches plus up to 100 requests per scan while the backlog of unknown shops lasts.
2. **Read more shops for the same quota.** `shop_discovery_top` 1,500 → 2,800. The top
   `shop_discovery_every_scan` (200) best sellers are read every scan; the rest only when `shop_id % 2` matches
   the parity of the etsy_signals run count, so each is read once a day. Shop reads per scan stay ~1,500.
   On the 2026-12-17 data this reads 33 of the 39 known shops with missing listings (was 19).

Both stay under `quota_reserve`: new-shop fetches stop like shop discovery does.

## Not changed
Non-US shops and listings older than 45 days stay excluded.

## Follow-up 2026-12-22: what counts as a US shop
Re-compare on 2026-12-22: still 49% (175/357). The relevance search met 157 new shops in 10 scans, none of them
among podtrends' missing signals. The big missing US shops (UpTopNorth 192 orders/day, OldSchoolCulture 187,
DaisyDesignSelection 76…) all have `shop_location_country_iso = "US"` but `is_shop_us_based = False`: that flag
describes the seller, not where the shop sells from. We filtered on it, so these shops were dropped everywhere,
and the relevance search kept re-fetching and dropping them (the cause of only 3–5 "new" shops per scan).

Change: a US shop is one located in the US **or** flagged US-based (`is_us_shop` in `connectors/etsy.py`), used
by listing normalization and `shop_info_from_payload`. A sample of 300 newest listings for 3 queries: 154 kept
before, 29 more kept now (+19%). `max_tracked` stays 50,000 (45.4k tracked), which also caps the extra batch
requests at ~46 per scan.

## Follow-up 2026-12-24: remember rejected shops
Re-compare on 2026-12-24 (two days after the US-shop fix): 52% (167/322); 60% counting only listings ≤ 45 days.
13 matched listings came from shops first seen since 2026-12-22.

Replaying the new-shop search on the VPS showed it stuck on the first five queries: `shop_location` barely filters,
so ~33 of the 50 candidates per scan were non-US shops, fetched and dropped again every scan, and the cap was
reached before the 18 later queries were searched. Rejected shop ids now go to `rejected_shops` and are skipped
for `new_shop_retry_days` (30). The relevance search does not surface every big shop (UpTopNorth and
OldSchoolCulture were not in the top 100 for book queries), so this improves reach but is not complete.
