# UI refresh, round 1: top navigation + design system (2026-12-10)

## Why
The user finds the "Press Room" UI dated next to podtrends.io (light top bar grouped by source, Inter, light gray
background, white panels, dense type). The refresh is split into rounds, each designed and deployed on its own:

1. **This round**: app frame (navigation) and design tokens/primitives. Every page changes colour, type and menu;
   page layouts stay as they are.
2. Main pages: Mẫu Etsy đang lên, Từ khoá đang lên, Pinterest, Tổng quan (filter panel, cards, tables).
3. Remaining pages.

## Navigation (grouped by source)
A white top bar (sticky, 56px) with the logo, source groups and icon actions, plus a sub-menu row for the group the
current page belongs to.

| Group | Sub-menu items |
|---|---|
| Etsy | Mẫu đang lên `/signals`, Bán chạy `/products`, Shop Etsy `/shops`, Ngách mới nổi `/topics`, Công cụ tag `/tools` |
| Pinterest | Từ khoá trên Pinterest `/pinterest` (single item: the group link goes straight there) |
| Shopify | Đối thủ Shopify `/competitors` (single item) |
| Từ khoá | Từ khoá đang lên `/trends`, Google `/trends?source=google_suggest` |
| Nghiên cứu | Phân tích ngách `/niche`, Lịch mùa vụ `/calendar` |

- The logo links to Tổng quan `/`. Pages with no group (`/`, `/alerts`, `/work`, `/watchlist`, `/settings`) show no
  sub-menu row.
- Right side, icon buttons with text labels for screen readers and a tooltip: Tin mới (bell + unread count),
  Việc của tôi, Watchlist, source status, Cài đặt.
- Source status: a dot (green = all enabled sources fine; amber = some source not configured or its last run failed /
  partial). Clicking opens a popover listing each source, its last run age and status (today's `PressStatus` list,
  restyled for a white background).
- A group is active when the current path matches one of its items (for `/trends?source=…` the query decides between
  "Từ khoá đang lên" and "Google"). Detail pages (`/trends/123`, `/topics/x`, `/shops/x`) belong to their parent's
  group.
- Below 1024px: logo + Menu button; the drawer lists every group with its items, then Tin mới, Việc của tôi,
  Watchlist, Cài đặt, and the source list. Escape and the backdrop close it; focus returns to the Menu button.

## Pinterest page
The Pinterest view moves from the `/trends` tab to its own page `/pinterest` (PageHeader + the existing
`PinterestTrends` component). `/trends?view=pinterest` redirects to `/pinterest`. `/trends` reads an optional
`?source=` for its source filter so the "Google" menu item works.

## Design tokens (`app/globals.css`)
Token names stay, so the ~700 existing class usages restyle without page edits:

| Token | Old | New |
|---|---|---|
| paper (page background) | #f3f5f7 | #f3f3f3 |
| sheet (panels) | #ffffff | #ffffff |
| ink (text) | #16181d | #1f2328 |
| ink-2 (secondary text) | #5e6472 | #6b7280 |
| rule (borders) | #dde1e7 | #e5e7eb |
| cyan → accent blue | #0a7fa6 | #2563eb |
| go | #1f8a5b | #16a34a |
| stop | #c8371d | #dc2626 |
| yellow (warning) | #e3a600 | #d97706 |
| magenta | #c8246e | #db2777 |

- `--color-cyan` keeps its name (used across pages) but becomes the blue accent; a new alias `--color-accent`
  points to it for new code.
- Font: Inter (latin + vietnamese) for body, headings and numbers (tabular figures). Archivo and Be Vietnam Pro are
  dropped; IBM Plex Mono stays for `code`. `font-display` maps to Inter, `font-wide`/`font-wider` become no-ops,
  so existing classes keep working.
- Card shadow: `0 1px 2px rgb(0 0 0 / 0.04)`; radius 8px on cards.
- Focus ring: 2px accent.

## Primitives (`components/ui/`)
Same props, new look:
- `AppShell`: the navigation above; content area max 1440px, padding 24px (16px on phones).
- `PageHeader`: title 20px semibold; `meta` (data date) moves to the right side, small gray; description 14px gray.
- `Card`: white, 1px border, 8px radius, light shadow.
- `Tabs`: active tab blue text with a 2px blue underline.
- `Button`: primary = blue fill; secondary = white with border; 36px (`md`) / 28px (`sm`).
- `Select`, `Checkbox`: 36px, white, border, blue focus.
- `HalftoneMeter` → `Meter`: a 64px (sm) / 96px (md) thin bar (6px, rounded, blue fill on gray track) with the
  same `value`/`label`/`size` props. Usages switch to `Meter`.
- `PressStatus` → `SourceStatus`: the dot button + popover described above.
- `RegistrationMark` logo mark replaced by a small blue rounded square with a rising-line icon (inline SVG).
- New `FilterPanel` (white panel; rows of `label` + controls), used from round 2 on; added now with the design page
  showing it.
- `app/design` (the internal style sheet page) is updated to show the new tokens and primitives.

## Out of scope (later rounds)
Per-page layouts, cards and filters; podtrends-style metric footers on listing cards; any backend change.

## Checks
`npx tsc --noEmit -p .` and `npm run lint`; on the preview (DB copy) screenshots at 1440×900 and 390×844 of
`/`, `/signals`, `/trends`, `/pinterest`, `/topics`, `/settings`; no horizontal overflow
(`document.documentElement.scrollWidth`); keyboard: Tab reaches every menu item, the drawer closes on Escape.
