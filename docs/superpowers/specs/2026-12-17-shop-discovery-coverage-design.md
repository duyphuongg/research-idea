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
