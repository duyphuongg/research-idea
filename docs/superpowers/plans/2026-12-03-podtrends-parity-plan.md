# Kế hoạch cập nhật POD Trend Radar theo podtrends.io

Ngày: 03/12/2026. Nguồn: duyệt podtrends.io (đã đăng nhập) các mục Discovery, Topics, Etsy (Listing signal, Top listings,
Shop explorer, Top tags, Tools, Watchlist), Meta (Video/Photo Ads, Shop Tracker), AI connections (MCP), Calendar, Images.

## Tóm tắt podtrends có gì so với app mình

| Mục podtrends | Họ làm | App mình | Kế hoạch |
| --- | --- | --- | --- |
| **Discovery** | Trang "nghiên cứu gì hôm nay": topic xếp theo điểm ưu tiên P0–100 kèm **lý do bằng chữ** ("tốc độ 2,2 listing mới/lần quét, đang tăng tốc; đã có hàng bán chạy; còn 22 ngày tới Christmas"), sản phẩm đang lên, ngách nóng, dịp sắp tới | Có bản tin sáng ☀️ trên Telegram; trang chủ là Trend Radar | **Giai đoạn 2** |
| **Topic detail** | Mỗi topic một trang: vòng đời early → confirmed, velocity, acceleration, thành viên mới / giữ / rớt, tab Products / Timeline / Subtopics / Competition / Evidence | Ngách mới nổi chỉ có thẻ, không có trang chi tiết, chỉ lưu 8 listing tiêu biểu | **Giai đoạn 2** |
| **Etsy Listing signal** | 41.933 listing; lọc theo loại SP / ngách / dịp / personalized (AI gắn nhãn); sort "New breakouts" (lần đầu đạt 2 lưu/ngày trong 3 ngày), "Heating up", "Fastest-growing views"; cờ "thiếu 2 ngày dữ liệu"; dải tag đang hot | ~11.000 listing, lọc keyword/tuổi; sort Δ lưu, Tăng đều, DSR | **Giai đoạn 3** |
| **Etsy Tools** | 8 công cụ: 13 tags, Tag optimizer (chấm điểm bộ tag của mình), Tag research, Image→Tag AI, Title generator, Description AI, Competitor tag extractor, Saved tag sets | Có 13 tags + Top tags + cụm từ tiêu đề (trong Phân tích ngách) | **Giai đoạn 3** (phần không cần AI), **Giai đoạn 5** (phần AI) |
| **Etsy Shop explorer** | 3.408 shop; phân loại shop (Mixed POD), lọc theo blank/ngách/personalized, chọn cột | 6.000+ shop, có nhịp, ≈ doanh thu, tung mẫu | Nhỏ, gộp vào **Giai đoạn 3** |
| **Meta Ads library** | 101.028 video + ảnh quảng cáo; AI gắn nhãn sản phẩm / ngách / dịp / mùa / góc tiếp thị / hook 0–3s / ưu đãi / định dạng; sort Winning now, Gaining momentum 7d, Copied by most Pages, Longest running; tải video | Chưa có. adspy (repo `dropship-idea`) có lõi quét + gom video + xếp tab, nhưng mới có 3 lượt quét đồ thú cưng | **Giai đoạn 4** + nhãn AI ở **Giai đoạn 5** |
| **Shop Tracker** | Theo dõi page Facebook: shop nào ra / dừng / dùng lại quảng cáo theo ngày | Có Đối thủ Shopify (theo dõi sản phẩm mới); adspy có watched_competitors | **Giai đoạn 4** |
| **AI connections (MCP)** | MCP server để Claude/ChatGPT/Claude Code hỏi dữ liệu bằng lời ("ngách nào cho Valentine có nhiều quảng cáo nhất…") | Chưa có | **Giai đoạn 6** |
| **Calendar** | 3 dạng xem (Action list / Month grid / Quarter roadmap); ô "làm ngay bây giờ"; giai đoạn T-90 → T+14 có "handoff" sang dịp kế; mỗi dịp gắn ~100 topic AI | Có giai đoạn, hạn chót, dải 60 ngày, ngách mới nổi khớp dịp | **Giai đoạn 7** (bổ sung nhỏ) |
| **Merch (Amazon)** — Best sale, BSR, ước tính đơn/ngày | Mảng lớn nhất của họ | Đã gỡ Amazon (09/10) vì dữ liệu không chính xác | **Không làm** (trừ khi anh muốn mở lại) |
| **Images / Downloads** | Tách nền, lấy artwork từ mockup, tải artwork của listing Amazon | — | **Không làm** phần lấy/tải artwork của người khác (rủi ro bản quyền). Tách nền + phóng 4K cho design của mình: tuỳ chọn, để sau |

## Giai đoạn 0 — Sửa gấp (làm trước mọi thứ, ~nửa ngày)

1. **Thông báo hỏng từ 12/11.** Code Shopify (đợt 3) chưa commit nhưng launchd đang chạy nó, DB chưa có bảng
   `shopify_*` → bước tạo tin lỗi 30 lần (trang Tin mới không có tin mới suốt 3 tuần). Sửa: commit đợt 3 →
   `make migrate` → `make restart`, kiểm tra lần quét kế tiếp tạo được tin trong app.
2. **Tạm tắt Telegram** (anh chọn 03/12): thêm công tắc `telegram_enabled: false` trong `config/alerts.yaml` — tắt mọi
   tin gửi đi (tin sau lần quét, bản tin sáng ☀️, tổng kết tuần). Tin vẫn lưu ở trang **Tin mới**; bật lại chỉ cần đổi
   thành `true`.
3. **App tắt theo lệnh gọi** (lỗi 10/11): `make up` khởi động server trong cùng nhóm tiến trình. Sửa: chạy server ở
   session riêng (`setsid` qua python/perl).
4. **SQLite chưa bật WAL** (`journal_mode=delete`): quét đang ghi thì web chờ / "database is locked". Sửa: bật WAL +
   `busy_timeout` trong `db.py`, bỏ VACUUM sau mỗi lần quét (chuyển sang hằng tuần).
5. **Trang Bán chạy tải toàn bộ ~479.000 snapshot mỗi lần mở** (`services/hot.py`). Sửa: chỉ lấy 21 ngày + cache theo
   lần quét.
6. Giảm tin ⭐ sản phẩm hot (13–61 tin/ngày, 619 tin chưa đọc): chỉ top 3 mỗi lần quét; thêm "Đánh dấu đã đọc tất cả".

## Giai đoạn 1 — Gỡ NFL, cầu thủ và thể thao (~nửa ngày)

Anh chọn (03/12): gỡ cả tin 🏆 Sự kiện lớn và bỏ hết danh sách tên đội / cầu thủ trong kiểm tra thương hiệu.

Gỡ khỏi app:

| Phần | File / dữ liệu |
| --- | --- |
| Trang **NFL tuần này** + khối Khoảnh khắc NFL | `frontend/app/nfl/`, `components/NflMoments.tsx`, mục menu, types trong `lib/api.ts`, nhãn nguồn |
| API + service | `api/nfl.py`, `services/nfl.py` |
| Job quét NFL trong lần quét 8:00/20:00 | `pipeline/nfl.py`, `connectors/espn_nfl.py`, đăng ký trong `pipeline/jobs.py`, `connectors/registry.py` |
| Job quét **mỗi giờ** (Khoảnh khắc NFL) | `pipeline/nfl_moments.py`, `services/hourly.py`, `scripts/hourly.py`, `deploy/launchd/hourly.plist.template`, target `install-hourly` / `hourly-now`… trong Makefile; gỡ launchd `io.podtrendradar.hourly` |
| Tin 🏈 Cầu thủ NFL và 🗯️ Khoảnh khắc NFL | `analysis/alerts.py`, `services/alerts.py`, `notify/telegram.py`, `config/alerts.yaml` (`nfl_*`), trang Tin mới |
| Mục NFL trong bản tin sáng ☀️ | `services/brief.py` |
| Tin 🏆 **Sự kiện lớn** + job mỗi giờ (phút 15) | `connectors/espn_events.py`, `services/events_watch.py`, `scripts/events.py`, `config/events.yaml`, launchd `io.podtrendradar.events`, target `install-events` / `events-now`…, mục "Sự kiện lớn" ở Cài đặt và "Bản in hôm nay" |
| Tên đội / cầu thủ trong **kiểm tra thương hiệu** | `analysis/nfl_match.py`, phần đội/cầu thủ trong `analysis/ip_check.py` và `services/ip.py`; kiểm tra chỉ còn dùng danh sách tự nhập `config/ip_terms.yaml` (giải đấu, thương hiệu, nhân vật, người nổi tiếng, khẩu hiệu) |
| Bảng dữ liệu | `nfl_performances`, `nfl_player_demand`, `nfl_moments`, `nfl_players`, `sports_teams` — migration xoá bảng (sau khi sao lưu) |
| Tài liệu | `docs/HUONG-DAN.md`, `CLAUDE.md` |

Sau khi gỡ: chỉ còn 1 lịch launchd quét 8:00/20:00 (cộng tự bật app khi đăng nhập).

## Giai đoạn 2 — "Hôm nay nghiên cứu gì" + trang chi tiết ngách (~2–3 ngày)

1. **Trang Hôm nay (`/today`, làm trang chủ)** — gộp dữ liệu đã có thành 1 danh sách ưu tiên:
   - Điểm ưu tiên 0–100 cho mỗi ngách = tốc độ lưu (Ngách mới nổi) + tăng tốc so tuần trước + có listing Steady/Super
     Breakout + gần dịp lễ (Lịch) + cạnh tranh thấp (Etsy đếm) − dính thương hiệu − đã đánh dấu Đã đăng/Bỏ qua.
   - Mỗi dòng có **lý do bằng chữ** sinh theo quy tắc (không cần AI): "Tăng 140% so tuần trước · 3 listing bứt phá ·
     còn 22 ngày tới Christmas · cạnh tranh thấp (6.200 listing)".
   - Khối phụ: listing mới đang chạy, shop đang tăng tốc, đối thủ Shopify vừa ra mẫu, dịp sắp tới + việc cần làm ngay.
   - Bản tin sáng ☀️ dùng chính danh sách này (bỏ phần NFL).
2. **Trang chi tiết ngách (`/topics/[key]`)**:
   - Lưu **toàn bộ** listing thành viên mỗi ngày (hiện chỉ 8) → tính **mới / giữ / rớt** giữa 2 ngày.
   - **Vòng đời**: mới thấy → đang lên → xác nhận (≥ N ngày liên tiếp trong top) → hạ nhiệt; vẽ timeline điểm + số
     thành viên.
   - Tab: Sản phẩm (lưới, lọc mới 24h), Tag con / ngách con, Cạnh tranh (số listing Etsy, giá p25/median/p75 — tái dùng
     Phân tích ngách), Bằng chứng (listing bứt phá, shop đang bán).

## Giai đoạn 3 — Nâng cấp Etsy (~2–3 ngày)

1. **Listing Signals**:
   - Sort **"Mới bứt phá"**: lần đầu đạt ≥ 2 lưu/ngày trong 3 ngày qua; **"Đang nóng lên"**: tốc độ lưu tăng so 3 ngày
     trước; **"Lượt xem tăng nhanh"**.
   - **Cờ thiếu dữ liệu** khi có ngày không quét (đã gặp: 30/10–02/11).
   - **Dải tag đang hot** đầu trang (đếm tag trong listing đang lên).
   - **Mở rộng số listing theo dõi**: thêm truy vấn (personalized, comfort colors, family, pet…) — kiểm hạn mức Etsy
     5.000 request/ngày trước.
2. **Công cụ tag & tiêu đề** (trang `/tools`, không cần AI):
   - **Chấm điểm bộ tag**: dán 13 tag của mình → điểm từng tag (độ phổ biến trong listing đang lên, trùng lặp, quá dài,
     dính thương hiệu) + gợi ý thay thế.
   - **Nghiên cứu tag**: nhập 1 tag → tag đi kèm nhiều nhất, xu hướng 30 ngày, 10 listing đang lên dùng tag đó.
   - **Tạo tiêu đề**: ghép cụm từ hay dùng của ngách theo cấu trúc tiêu đề Etsy.
   - **Bộ tag đã lưu**: lưu / so sánh / copy các bộ 13 tag theo ngách.
3. **Shop explorer**: nhãn loại shop (áo / quà personalized / mixed) suy từ loại sản phẩm của listing; chọn cột hiển thị.

> **Phần còn sót, xong 04/12:** thêm 8 truy vấn Etsy (~850/5.000 lượt gọi mỗi lần quét); xu hướng lượt lưu 30 ngày và
> 3 tiêu đề gợi ý trong Nghiên cứu tag; so sánh 2 bộ tag đã lưu; chọn cột ở Shop Etsy. **Bỏ** nhãn loại shop: DB chỉ có
> listing áo của mỗi shop nên không suy ra được loại shop.

## Giai đoạn 4 — Quảng cáo Meta qua adspy (~2–3 ngày, sau khi có dữ liệu)

> **Tạm dừng 04/12 (anh: "phần quảng cáo làm sau cũng được").** Phía adspy đã làm được một phần: quét và gom nhóm quảng cáo ảnh, chưa commit. Trạng thái và việc còn lại ghi ở
> `dropship-idea/docs/superpowers/specs/2026-12-04-image-ads-pod-design.md`. Triển khai lên VPS: máy Mac quét rồi đẩy `adspy.db` lên VPS, research-idea đọc qua `ADSPY_DB_PATH`.

1. **Thu dữ liệu (anh làm trong adspy)**: quét từ khoá POD/quà personalized (ví dụ: funny shirt, custom shirt, family
   christmas shirt, personalized gift, custom ornament, dog mom shirt…) và theo dõi page của brand đối thủ. Tôi có thể
   chuẩn bị danh sách từ khoá theo Watchlist + Ngách mới nổi.
2. **Trang "Quảng cáo Meta" trong POD Trend Radar** — chỉ đọc DB adspy (`~/Library/Application Support/adspy/adspy.db`):
   - Video quảng cáo (ảnh thumbnail, số ngày chạy, số quảng cáo, số page dùng chung, trang đích).
   - Sort giống họ: **Đang thắng** (tab winning/scaling), **Tăng tốc 7 ngày**, **Nhiều page copy nhất**, **Chạy lâu nhất**.
   - Lọc theo số ngày chạy, số page, quảng cáo mới trong 7 ngày, ngách (từ khoá quét).
   - Nút **Theo dõi store** → đưa store Shopify sang trang Đối thủ Shopify (xem họ ra mẫu gì).
3. **Shop Tracker**: hiển thị page/store adspy đang theo dõi — số quảng cáo đang chạy theo ngày.
4. Có thể cần sửa thêm phía adspy (repo `dropship-idea`): quảng cáo dạng ảnh, lịch quét lại hằng ngày cho từ khoá POD.

## Giai đoạn 5 — Lớp AI (hoãn: chưa có API key; ~2 ngày khi có)

Anh chọn (03/12): làm các giai đoạn khác trước. Khi có API key (Claude hoặc Gemini) sẽ ước tính chi phí rồi làm.
1. **Gắn nhãn tự động** cho listing Etsy và quảng cáo Meta: loại sản phẩm, ngách, dịp, mùa, personalized; với quảng cáo
   thêm góc tiếp thị, hook 0–3 giây, ưu đãi. → bật bộ lọc theo nhãn ở Listing Signals và Quảng cáo Meta.
2. **Sinh tiêu đề / mô tả** chuẩn Etsy & TikTok Shop từ ngách + tag.
3. **Ảnh → tag**: đưa ảnh design của mình, nhận tag + mô tả phong cách.
4. Kết quả AI luôn qua bộ kiểm tra thương hiệu.

## Giai đoạn 6 — MCP server cho dữ liệu của app (~1 ngày)

> **Tạm hoãn 04/12.** Bản thiết kế: `docs/superpowers/specs/2026-12-04-mcp-server-design.md`. MCP server gọi API của app qua HTTP (`RADAR_API_URL`), không mở DB.

Một MCP server **chỉ đọc**, chạy trên máy, để Claude Code / Claude desktop hỏi dữ liệu bằng lời, ví dụ: "ngách nào cho
Valentine đang lên mà cạnh tranh thấp?", "shop Etsy nào tung nhiều mẫu tuần này, họ bán gì?", "đối thủ Shopify X vừa ra
mẫu gì?". Công cụ: ngách mới nổi, listing signals, shop, đối thủ Shopify, lịch, quảng cáo (adspy). Không giới hạn lượt
gọi như họ (50/ngày) vì chạy trên máy anh.

## Giai đoạn 7 — Lịch mùa vụ bổ sung (~nửa ngày)

> **Xong 04/12** — `docs/superpowers/specs/2026-12-04-calendar-extras-design.md`.

- Ô **"Làm ngay"** đầu trang: số dịp đang ở giai đoạn thiết kế / lên sản phẩm / cao điểm.
- Dạng xem **lưới tháng** và **lộ trình quý**.
- **Handoff**: khi một dịp vào cao điểm, gợi ý dịp kế tiếp cần chuẩn bị.
- Thêm dịp nhận thức còn thiếu (Diabetes Awareness Month, Bullying Prevention Month…).

## Song song — dọn code (theo review 12/11)

> **Xong 04/12; hai việc cuối xong 07/12:**
> - `config_files.load_dataclass` đọc config theo kiểu của từng trường.
> - `pipeline/runs.py` (start/finish run); `run_scan` chuyển lên `services/scans.py`. `pipeline/` chỉ còn đọc `services.shops`.
> - Quét ngay / quét theo lịch chạy trên luồng riêng.
> - Thêm shop Shopify ghi DB ngoài event loop; hai lần thêm cùng lúc trả 409.
> - Sau mỗi lần quét xoá snapshot listing/shop cũ hơn `snapshot_retention_days` (120, 07/12 giảm còn 90: trang dài nhất đọc 90 ngày).
> - `lib/useApi.ts` dùng cho 10 trang; niche, alerts, competitors và AppShell giữ cách riêng.
> - `app/clock.py`: `utcnow` / `utc_today` (ngày dữ liệu, theo UTC) / `us_today` (lịch bán hàng, giờ Mỹ). Trang đối thủ trước dùng ngày máy Mac nên lệch 1 ngày từ 0h–7h sáng.
> - Index cột ngày của `product_snapshots` / `shop_snapshots` (migration `a7c9e1b3d548`): lấy ngày mới nhất từ 38ms còn dưới 1ms.
> - 07/12, tối ưu chạy nền: gọi Etsy 4 yêu cầu cùng lúc (`concurrency`, vẫn ≤ 5/giây; đo 1,6 s/shop, 2,6 s/100 mẫu khi gọi lần lượt);
>   chỉ lưu dữ liệu thô khi lần chạy lỗi (trước ~58 MB/lần quét); `journal_size_limit` 64 MB + `wal_checkpoint(TRUNCATE)` sau quét
>   (file -wal từng 224 MB); bản sao lưu nén gzip (145 → 43 MB), giữ 3 bản.
> - 07/12: `product_snapshots` / `shop_snapshots` khoá (chủ, ngày) WITHOUT ROWID (migration `b8d0f2c4e659`, bỏ id + index trùng,
>   −35% hai bảng); `services/cache.per_scan` giữ kết quả nặng (Best Sellers, chỉ số shop, tag corpus, tra tag) tới lần quét
>   sau (khoá = `max(scan_runs.finished_at)`): /api/shops 1,2 s → 0,07 s, tra tag 1,8 s → 0,002 s, /api/products 1,1 s → 0,14–0,56 s;
>   backend tốn thêm ~230 MB RAM.

- Gỡ phụ thuộc vòng `pipeline/` ↔ `services/` (tách `start_run`/`finish_run`, đưa phần sau quét lên tầng điều phối).
- Một hàm đọc config dùng chung (hiện 4 bản sao, kiểu dữ liệu bool/str sẽ bị đọc thành số).
- "Quét ngay" và "Thêm shop Shopify" không chặn web (chạy nền); thêm shop trùng trả 409 thay vì 500.
- Gom ngày theo UTC / giờ Mỹ vào một chỗ; index cho các truy vấn "ngày mới nhất"; dọn snapshot cũ > 120 ngày.
- Frontend: hook tải dữ liệu dùng chung (đang chép lặp ở 13 file).

## Thứ tự đề xuất

| # | Việc | Ước lượng |
| --- | --- | --- |
| 0 | Sửa gấp (tin trong app hỏng, tạm tắt Telegram, app tự tắt, WAL, tốc độ Bán chạy, giảm tin ⭐) | ~0,5 ngày |
| 1 | Gỡ NFL / cầu thủ / Sự kiện lớn / tên đội trong kiểm tra thương hiệu | ~0,5 ngày |
| 2 | Trang Hôm nay + chi tiết ngách | 2–3 ngày |
| 3 | Nâng cấp Etsy + công cụ tag | 2–3 ngày |
| 4 | Quảng cáo Meta qua adspy (song song: anh quét dữ liệu POD trong adspy ngay từ bây giờ) | 2–3 ngày |
| 6 | MCP server | ~1 ngày |
| 7 | Lịch bổ sung | ~0,5 ngày |
| 5 | Lớp AI — hoãn đến khi có API key | ~2 ngày |

Mỗi giai đoạn: viết design ngắn trong `docs/superpowers/specs/`, test, xem trước trên bản sao DB, rồi commit + deploy khi
anh đồng ý.

## Không làm

- Amazon Merch (BSR, ước tính đơn/ngày): đã gỡ vì dữ liệu không chính xác.
- Tải artwork của người khác, tách artwork từ mockup: rủi ro bản quyền.
- Membership / giới hạn lượt dùng: app một người dùng.
