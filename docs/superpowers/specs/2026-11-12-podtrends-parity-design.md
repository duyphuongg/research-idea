# Ideas from podtrends.io (round 3) — design

Date: 2026-11-12. podtrends.io (the renamed merchtrends.io) added Meta ads intelligence, "Brand Spy" for Shopify/DTC
stores, Etsy catalog-growth benchmarks and a 60-day event horizon. The user picked: Shopify competitor tracking, Etsy
catalog growth, a 60-day timeline. Meta ads: covered by the user's own adspy app (see §4), not rebuilt here.

## 1. Etsy catalog growth ("tốc độ tung mẫu")

From existing `shop_snapshots.listing_count`:
- `listings_7d = window_delta(listing_count, latest, 7)` (same windows/slack as sales). `ShopOut.listings_7d`.
- Shop table: a small second line under **Listing** (`+12 mẫu/7 ngày`, like pace under sales); sort `listings_7d`
  ("Tung mẫu 7 ngày"); chip **Đang tung mẫu** = sort by `listings_7d`.
- Shop detail: stat "+Mẫu 7 ngày".
Reading: a shop adding many listings while its sales grow is testing designs that sell — look at its newest products.

## 2. Shopify competitor tracking ("Đối thủ Shopify", `/competitors`)

POD brands on Shopify publish `https://<domain>/products.json` (public storefront JSON, no key).
- Tables `shopify_stores` (domain PK, name, added_at, last_checked_at, last_status, last_error, product_count,
  baseline_done) and `shopify_products` (store, product_id, handle, title, product_type, tags, price, image_url,
  url, published_at, first_seen_on; unique store+product_id).
- Job `shopify` in the daily scan (after Etsy jobs): per store, GET `products.json?limit=250&page=N` for
  N = 1..`max_pages` (config `config/shopify.yaml`, default 4), 1 request/second, stop on a short page. Upsert;
  a product id not seen before gets `first_seen_on = today`. The first successful check of a store is a baseline
  (`baseline_done`), so its whole catalogue is not "new".
- Alert `shopify` 🛍️ (silent) per store when a scan found ≥ `alert_min_new` (default 3) new products: title =
  store name, reason = "N mẫu mới", image = newest product. Cooldown as other alerts (subject = store hash).
- API: `GET/POST /api/competitors` (add by URL/domain; normalised to host; validated by one fetch), `DELETE
  /api/competitors/{domain}`, `GET /api/competitors/{domain}/products?days=` (newest first; `new` = first seen
  within 7 days and after baseline), each product with `ip_level`.
- Page: add box, store cards (name, domain, product count, +mẫu 7 ngày, last check / error), click → grid of
  products (image, title, price, published date, Mới badge, IP badge, link). Nav: "Nghiên cứu sâu".

## 3. 60-day timeline on Lịch mùa vụ

Top of `/calendar`: one horizontal strip for the next 60 days (today line at the left), each event as a bar from
`design_start` to `end` with markers for launch-by and order-by; bars coloured by current phase. Click → scrolls to the
event card. Each event card also gets **Ngách mới nổi khớp dịp**: latest topics whose key/aliases contain a theme word
(`CalendarEventOut.topic_matches`, up to 6, with score and new flag).

## 4. Meta ads — reuse adspy

`~/Phuong-data/pod/dropship-idea` is the user's adspy: an Electron app that scans Meta Ad Library locally, groups
ad copies by video fingerprint, ranks videos (Potential/Winning/Scaling/Evergreen) in SQLite
(`~/Library/Application Support/adspy/adspy.db`). It currently holds only pet-product scans. Plan (not built in this
round): user scans POD keywords in adspy; then POD Trend Radar reads that DB read-only and shows apparel ads per niche.
