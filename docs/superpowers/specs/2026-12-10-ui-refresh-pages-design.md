# UI refresh, rounds 2–3: page layouts (2026-12-10)

Follows `2026-12-10-ui-refresh-shell-design.md` (top navigation, tokens). The user asked to redo every page in the
podtrends.io style and to commit/push only once all pages are done. Behaviour, data and API calls stay the same:
this is layout and presentation only.

## Page patterns (apply to every page)

**P1 Header.** `PageHeader` with title, one-line description, `meta` (data date / "Cập nhật …") on the right.
Filter controls do not go in `actions`; `actions` holds only page-level buttons (e.g. "Quét ngay", "Thêm").

**P2 Filter panel.** All filters of a list page live in one `FilterPanel` (white panel) made of `FilterRow`s, each
with a short label on the left, e.g. "Sản phẩm" (keyword, product type, occasion, price), "Hiệu suất" (speed,
save rate, age), "Hiển thị" (checkboxes like hide IP, max per shop), "Tag hot" (chips). Active one-off filters
(shop, keyword from a link) show as removable chips (`FilterChip`: "Shop: X ×") in a last row, with
"Bỏ hết lọc" on the right of that row when anything is filtered. Pages with one or two controls skip the panel and
put them in the result bar.

**P3 Result bar.** Between the panel and the results: on the left the count ("30 / 506 mẫu") and the status tabs
(if any); on the right "Sắp xếp" + a select. One line of legend/help may follow in small gray text.

**P4 Cards (product/listing).** `CARD_CLASS`: white, 1px border, 8px radius, hover shadow. Image 4:5 with solid
status pills top-left (`SignalPill`: Mới bứt phá = blue, Tăng đều = green, Bán ổn định = dark gray, Đang đo =
amber, others gray; IP badge under it). Body: price (left, semibold) and shop (right, gray, truncates); title in 2
lines; headline metric (big number + unit) with age/date on the right. Footer: `MetricGrid`, a row of 2–3 cells
separated by vertical rules, each "label / value / change" (e.g. Lượt lưu 1.2k +44, Lượt xem 9.8k +585, Tỉ lệ lưu
3.1%). Secondary details (tags, work status) stay below the grid, compact.

**P5 Tables.** Inside a padding-less `Card`; header row `bg-paper/60`, 12px medium gray labels; rows 14px with
`hover:bg-paper/50`; numbers right-aligned, tabular; first column the name in semibold. Columns that do not fit on
phones hide (`max-md:hidden`) and their value moves under the name.

**P6 Stat tiles.** Overview numbers use `StatTile` (label, big value, optional sub/delta) in a grid of white cards.

**P7 Sections.** A page made of blocks (Tổng quan, detail pages) uses `Section` titles (18px semibold) with the
"Xem tất cả" link on the right; block content sits in white cards.

**P8 Empty / loading / error.** `EmptyState` (dashed white panel, says what to do), skeleton blocks (`bg-rule/40
animate-pulse` rounded) for loading lists, `Notice` for errors. Missing data is `—`.

## New primitives
- `components/ui/StatTile.tsx`: `StatTile({ label, value, sub?, href? })`.
- `components/ui/FilterPanel.tsx`: add `FilterChip({ children, onRemove })`.
- `components/ui/MetricGrid.tsx`: `MetricGrid({ cells: { label; value: ReactNode; sub?: ReactNode }[] })`.
- `components/SignalCard.tsx`: `SignalPill`, cards per P4; `ProductCard` uses the same pieces.

## Pages
Tổng quan, Tin mới, Việc của tôi, Watchlist, Mẫu Etsy đang lên, Bán chạy, Shop Etsy (+ chi tiết), Ngách mới nổi
(+ chi tiết), Công cụ tag, Pinterest, Đối thủ Shopify, Từ khoá đang lên (+ chi tiết), Phân tích ngách, Lịch mùa vụ,
Cài đặt, and the internal `/design` sheet.

## Checks
tsc + lint clean; every page screenshotted on the preview at 1440×900 and 390×844 with no horizontal overflow;
one commit with everything, then push (deploys).
