# Data check: POD Trend Radar vs podtrends.io (03/12/2026)

Same day, same features, compared listing by listing (Etsy listing ids) and shop by shop (shop names).
Scripts and raw extracts: session scratchpad (`compare/`), not kept in the repo.

## Etsy shops (podtrends Shop Explorer top 39 by 7-day sales, their data 08:03)

| Result | Shops |
| --- | --- |
| In both, refreshed today | 14 — total orders within 0–15, 7-day orders 2–5% lower on our side (we snapshot a few hours earlier). **Numbers agree.** |
| In both, our data stale | 5 — MugvoyageCo (last 29/10: our +7d 916 vs their 4,175), Godmerch (23/11), LucumaStudioDesign (26/11), CustombyTexas (02/12). A shop is only refreshed when one of its listings shows up in a scan. The app hides +7d for shops > 3 days stale, so it shows "—", not a wrong number. |
| Not in our DB | 20 — 8 are outside the US (PT, VN, GB, CA, GE: excluded by design), 12 are US shops we never discovered (ModPawsUS, UpTopNorth, OldSchoolCulture, NiftyTeeCrafts, CustomTrendyGoods, TeeForUSA, TeeLore, lalalagiftland, LoveStitchesCo, BabylonPrints, ShiningPearlClothing, EmbroiderWise). |

## Etsy listing signals (podtrends top 30 "new breakouts")

| Result | Listings |
| --- | --- |
| Outside our scope by design | 16 — 10 not apparel (calendar, pajama pants, ornaments, lamp…), 6 non-US shop / non-USD |
| Digital (DTF transfer) | 1 — excluded by design |
| **Apparel, US, USD — should be in our app** | **13 — we track only 2 of them** (both match exactly: views 640 = 640, 346 = 346; saves within 1–2) |

### Root cause
1. **Discovery covers ~1% of new listings.** Each scan reads the 300 newest results of ~16 searches. Measured
   today, 300 newest results span **6 minutes** for "shirt", 24 minutes for "christmas shirt", 12 minutes for
   "sweatshirt". Two scans a day ⇒ we sample well under an hour of a day's new apparel listings.
2. **The shops are already known:** 11 of the 12 missed listings belong to shops already in our DB. podtrends
   tracks 3,408 shops and reads their new listings; we never read a shop's listings, only search results.

## Trending tags
Our top tags among rising listings (christmas sweatshirt, christmas gift, comfort colors tee, comfort colors,
christmas shirt…) match podtrends' top Etsy tags — the measured trend direction is the same.

## Topics (Ngách mới nổi)
podtrends' topics come from Amazon Merch, so only the direction is comparable. Ours lead with small viral clusters
(santa selfie, Fiona/Cincinnati hippo, GTA 6, auburn fan) built from 5–9 listings — a symptom of the 1% sample.
Several are trademark risks no longer flagged since the team list was removed (auburn = university, GTA 6 / vice
city = Rockstar); marvel and grinch are flagged red and hidden by default.

## Calendar
Thanksgiving 26/11/2026 and Christmas (22 days) match.

## Fix proposed
- **Shop-based discovery** each scan: read the newest listings (`/shops/{id}/listings/active?sort_on=created`,
  1 request per shop, shop info included so the shop snapshot is refreshed too) for the top shops by 7-day sales +
  all watched shops. Quota: Etsy 5,000 requests/day; today ~700/day are used → budget ~1,500 shops/day.
- Raise `max_tracked` (20,000 cap) so the larger sample can be followed for 45 days (~500 batch requests/scan).
- Keep refreshing top shops directly so they never go stale.
- After 1–2 weeks of the larger sample, re-run this comparison.

## Follow-up 04/12 (after the 03/12 20:00 and 04/12 08:00 scans)
- Coverage of the 12 relevant podtrends listings: 2 → 8 (shop-based discovery works; numbers agree).
- New problem: **0 listings classed "super breakout"**, and podtrends' #3 (Family Christmas Pajamas, ~18 saves/day
  on our side) was "normal". Two causes:
  1. `breakout_min_dsr: 0.15` was unreachable — the best young listing in the DB has DSR 9.7%; of 46 listings
     ≤ 14 days at ≥ 5 saves/day, none reached 15%.
  2. A listing whose views Etsy had not refreshed yet (DSR unknown) fell to "normal" even at 18 saves/day.
- Fix: DSR only vetoes when measured; thresholds 5% (breakout) / 3% (steady). Dry run on the 04/12 data:
  super breakout 0 → 28, steady grower 70 → 370, graduated unchanged (465).
