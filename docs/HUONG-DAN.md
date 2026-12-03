# POD Trend Radar — Hướng dẫn sử dụng

Cập nhật: 12/11/2026

POD Trend Radar tìm ngách áo (t-shirt, sweatshirt, hoodie) đang lên ở thị trường Mỹ, mẫu Etsy đang bứt phá và shop đang ra đơn, rồi báo về Telegram. App chạy trên máy Mac, tự quét 2 lần/ngày lúc **8:00** và **20:00**.

**Nguồn dữ liệu** (chỉ thị trường Mỹ):

- **Etsy** (API chính thức): listing áo bán chạy theo từng keyword trong Watchlist, listing mới đăng để tìm mẫu bứt phá, thông tin shop (tổng đơn đã bán, số listing, rating).
- **Google gợi ý tìm kiếm**: cụm người Mỹ hay gõ sau "<keyword> shirt / hoodie / sweatshirt" → ngách con.
- **Google xu hướng ngày**: chủ đề đang nổi trong ngày ở Mỹ.

Amazon đã gỡ khỏi app (09/10/2026). Sau mỗi lần quét: chấm điểm ngách → tìm tin đáng báo → gửi 1 thông báo Telegram → sao lưu database.

---

## 1. Cách chạy

Thường ngày **không cần gõ lệnh**: app tự bật khi đăng nhập Mac và tự quét lúc 8:00/20:00. Các lệnh dưới đây chạy trong thư mục dự án `research-idea`.

| Việc | Lệnh / địa chỉ |
| --- | --- |
| Mở app trên Mac | http://localhost:3737 |
| Mở từ điện thoại / máy khác (bật Tailscale) | http://phuongbd.tail3efd85.ts.net:3737 |
| Bật app (backend + giao diện) | `make up` |
| Tắt app | `make down` |
| Khởi động lại (sau khi sửa code — build lại giao diện nếu cần, không mở trình duyệt) | `make restart` |
| Quét ngay, không chờ 8:00/20:00 | `make scan-now` (~8–12 phút, có thể gửi tin Telegram) |
| Trạng thái lịch quét + log gần nhất | `make daily-status` |
| Sao lưu database ngay | `make backup` |
| Xem trước tin tổng kết tuần (gửi thật vào Telegram) | `make digest-now` |

**Cổng**

- **3737** — giao diện, mở được từ máy khác qua Tailscale.
- **8020** — backend API, chỉ nghe trong Mac; giao diện tự chuyển `/api` sang đây.
- Trùng cổng với app khác: `make down && make up UI_PORT=4000` hoặc `API_PORT=8030`.

**Tự động trên Mac** (đã cài sẵn)

- Tự bật khi đăng nhập: `make install-autostart` / `make uninstall-autostart`.
- Quét 8:00 và 20:00: `make install-daily` (đổi giờ: `make install-daily DAILY_HOURS="7 19"`). Máy ngủ đúng giờ → quét bù khi máy thức.
- Sao lưu: sau mỗi lần quét, 1 bản/ngày trong `backend/data/backups/`, giữ 14 bản.

Mac phải bật và không ngủ thì điện thoại mới vào được app. Khi cắm sạc: System Settings → Battery → bật "Prevent automatic sleeping when the display is off".

---

## 2. Các menu

Menu trái chia 3 nhóm theo việc bạn đang làm:

- **Hôm nay** — Tin mới, Việc của tôi, Watchlist: việc cần xem/xử lý trong ngày.
- **Tìm ý tưởng** — Trend Radar, Ngách mới nổi, Listing Signals, Bán chạy, NFL tuần này, Lịch mùa vụ: nơi ý tưởng xuất hiện.
- **Nghiên cứu sâu** — Phân tích ngách, Shop Etsy, Đối thủ Shopify: đào kỹ một ngách hay một shop trước khi làm design.

**Cài đặt** và khối **"Bản in hôm nay"** nằm ở đáy menu.

**Gợi ý thứ tự mỗi sáng**

1. **Tin mới** / tin ☀️ Hôm nay làm gì — có gì đáng chú ý.
2. **Ngách mới nổi** → tab *Mới vào tuần này* — chọn 1–2 ngách, bấm **Phân tích ngách**.
3. **Listing Signals** → sắp xếp *Tăng đều (trừ spike)* — xem design thật trong ngách đó, bỏ qua mẫu có ⚡.
4. **Shop Etsy** → lọc nhanh *Đang tăng tốc* / *Đang tung mẫu*; **Đối thủ Shopify** → tab *Mới 7 ngày* — đối thủ vừa ra mẫu gì.
5. Đưa ý tưởng vào **Việc của tôi**.

### Trend Radar — "Ngách đang lên" (`/`)

Danh sách ngách xếp theo **điểm 0–100** cho thị trường Mỹ.

- **Điểm** = nhu cầu (lượt xem Etsy, gợi ý Google…) + đà tăng (so với tuần trước) − cạnh tranh (số listing trên Etsy). Thước chấm halftone cạnh điểm.
- **Tăng trưởng** ▲▼: so với 7–30 ngày trước (cần vài tuần dữ liệu mới có).
- **Nguồn**: chấm màu cho biết ngách có từ đâu (cyan = Etsy, vàng = Google).
- Khối **Sắp tới**: các dịp lễ gần nhất từ Lịch mùa vụ.
- Bộ lọc: **Nguồn**, **Loại keyword** (Seed + khám phá / Chỉ seed / Chỉ ngách khám phá), **Chỉ POD** (ẩn cụm không phải nhu cầu mua áo).
- **Cạnh tranh**: tổng số listing Etsy cho "<ngách> shirt" — Thấp (< 10.000), Vừa (< 50.000), Cao. Có cho keyword Watchlist và khoảng 30 ngách con điểm cao nhất (cập nhật mỗi 3 ngày).
- Sắp xếp **Cơ hội** = độ hot (nhu cầu + đà tăng) × độ ít cạnh tranh — ngách đang lên mà ít đối thủ lên đầu.
- Bấm tên ngách → **trang chi tiết**: 5 chỉ số, biểu đồ theo nguồn, keyword liên quan (ngách con/cha), sản phẩm Etsy.
- Nút **Theo dõi** → đưa ngách vào Watchlist. Link **Phân tích** → trang Phân tích ngách.

### Ngách mới nổi (`/topics`)

Chủ đề nhỏ trên Etsy đang được **lưu nhiều lên ở nhiều shop cùng lúc**. Tính lại sau mỗi lần quét (8:00/20:00).

- **Cách gom**: mỗi tag bỏ từ chung (shirt, tee, gift, women…) → "Black Cat Shirts" thành "black cat"; listing cùng tag gom thành một ngách. Hai ngách chung ≥ 60% listing thì gộp (hiện "cùng nhóm: …").
- Chỉ tính ngách có **≥ 5 listing của ≥ 3 shop**, và **không listing nào chiếm quá nửa** lượt lưu tăng — một listing viral không phải ngách. Listing có bản quyền và file thiết kế bị loại.
- **Tốc độ lưu** (dãy chấm + số ×): 1× = listing trung bình, 4.5× = gấp 4,5 lần; đủ 10 chấm từ 5×. Ngách ít listing bị kéo về mức trung bình, nên điểm cao là đáng tin.
- **Lưu 7 ngày**: tổng lượt lưu cả nhóm tăng trong 7 ngày. **So tuần trước** ▲▼: đang tăng tốc hay chậm lại.
- **Listing · shop**: quy mô — càng nhiều shop cùng lên, càng là xu hướng thật.
- Nhãn **Mới**: không có trong danh sách 7 ngày trước — đáng xem nhất (tab *Mới vào tuần này*).
- **🔴 Thương hiệu**: tên ngách dính nhãn hiệu (Disney, Mickey…) — mặc định ẩn (bỏ chọn *Ẩn ngách dính thương hiệu* để xem).
- 3 ngách đầu hiện thẻ lớn kèm 4 ảnh mẫu; từ hạng 4 là danh sách gọn. Bấm ảnh → mở listing trên Etsy.
- **Phân tích ngách →** mở trang Phân tích ngách; **+ Theo dõi** → đưa vào Watchlist.
- Tin 🧭 **Ngách mới nổi** (im lặng) khi ngách mới vào top 10, tối đa 3 tin mỗi lần quét.
- Ngưỡng chỉnh trong `backend/config/topics.yaml`.

### Phân tích ngách (`/niche`)

Nhập một keyword (hoặc bấm chip Watchlist) để xem trong một trang:

- **Cạnh tranh**: tổng listing Etsy theo áo thun / sweatshirt / hoodie và mức Thấp/Vừa/Cao.
- **Giá tham khảo**: giá thấp (p25) / trung vị / cao (p75) theo loại áo của listing shop Mỹ trong ngách, và giá trung vị của hàng bứt phá — dùng để đặt giá TikTok Shop.
- **Top Tags**: tag các listing trong ngách dùng nhiều nhất, số listing bứt phá dùng tag, nhãn **🔥 nổi** khi tag xuất hiện ở hàng bứt phá nhiều hơn bình thường. Lọc theo loại áo.
- **Bộ 13 tag**: 13 tag tốt nhất (≤ 20 ký tự, bỏ trùng số ít/số nhiều, ưu tiên tag của hàng bứt phá). Nút **Copy tag** (`a, b, c`) và **Copy #hashtag** (cho TikTok).
- **Cụm từ cho tiêu đề**: các cụm nhiều từ nên có trong tiêu đề sản phẩm.
- **Kiểm tra thương hiệu**: mỗi tag có nhãn 🔴 Thương hiệu (đừng dùng) hoặc 🟡 Cần kiểm tra. Bộ 13 tag và cụm từ tiêu đề **tự loại tag 🔴** (hiện danh sách đã loại). Ô **Kiểm tra câu chữ**: dán câu định in (mỗi dòng 1 câu) → app báo rủi ro.
  - App so với danh sách trong máy: tên giải/sự kiện (NFL, Super Bowl, World Series…), tên đội NFL/MLB/NBA/NHL (tự cập nhật hằng tuần từ ESPN; tên đầy đủ "Dallas Cowboys" = 🔴, tên đội đặc trưng đứng một mình "Yankees" = 🟡, tên là từ thông dụng "cowboys" = không báo), tên cầu thủ NFL (kể cả gọi tắt "cd lamb"), thương hiệu/nhân vật/người nổi tiếng/khẩu hiệu phổ biến.
  - USPTO không có API tra cứu miễn phí nên đây **không thay thế** tra cứu chính thức — dùng link **Tra thêm trên USPTO** cho câu quan trọng. Thêm/bớt từ trong `backend/config/ip_terms.yaml`.
- "Hàng bứt phá" ở đây gồm Super Breakout, Steady Grower và Graduated.

### NFL tuần này (`/nfl`)

Cầu thủ chơi nổi bật nhất trong tuần NFL, xếp theo **tiềm năng làm áo**. Dữ liệu từ ESPN, lấy ở mỗi lần quét (tuần hiện tại + tuần trước, chỉ trận đã kết thúc).

- Mỗi trận lấy 3 cầu thủ dẫn đầu: **Chuyền** (QB), **Chạy**, **Bắt bóng**. **Điểm** kiểu fantasy: chuyền yard/25 + 4/TD − 2/INT; chạy yard/10 + 6/TD; bắt bóng yard/10 + 6/TD + 0,5/lần bắt.
- **Tiềm năng 0–100** = 50% phong độ (xếp hạng điểm trong tuần) + 30% số gợi ý Google về áo cho "<tên> shirt" + 20% số listing Etsy "<tên> shirt" (nhu cầu đã có) + 10 nếu tên đang lên Google xu hướng ngày (🔥 Đang trend).
- Mặc định hiện tuần gần nhất đã đá đủ (≥ 10 trận); chọn tuần khác ở ô **Tuần**. Sắp xếp theo Tiềm năng / Điểm thi đấu / Etsy listing.
- Link **ESPN**, **Etsy** (tìm "<tên> shirt"), **Phân tích ngách**.
- **Khoảnh khắc đang hot** (đầu trang): tìm kiếm NFL đang lên top Google Mỹ — tình huống tranh cãi, chấn thương, phát ngôn… App quét Google Trends **mỗi giờ (phút 30)**, nhận ra cầu thủ (kể cả tên gọi tắt như "cd lamb") hoặc đội, kèm lượt tìm, tiêu đề bài báo, số listing Etsy "<khoảnh khắc> shirt".
- Tin 🗯️ **Khoảnh khắc NFL** (có chuông) khi một khoảnh khắc ≥ 20.000 lượt tìm; tối đa 2 tin/24 giờ, mỗi khoảnh khắc 1 lần (`nfl_moment_min_traffic`, `nfl_moment_max_per_day`). Lịch mỗi giờ: `make install-hourly` / `make uninstall-hourly`; chạy ngay: `make hourly-now`; log `backend/data/logs/hourly.log`.
- Lịch thi đấu (giờ VN, tới 1/11; sau đó +1 giờ): Thursday Night → sáng thứ Sáu 07:15; Chủ nhật → thứ Hai 00:00–03:25; Sunday Night → thứ Hai 07:20; Monday Night → thứ Ba 07:15. Mùa chính 10/9/2026–12/1/2027, playoffs từ 13/1, Super Bowl tháng 2/2027.
- Có tin 🏈 Telegram (có chuông) khi cầu thủ đạt tiềm năng ≥ 85 — thường sáng thứ Hai sau các trận Chủ nhật. Ngưỡng: `nfl_min_potential`, `nfl_max_per_week` trong `backend/config/alerts.yaml`.
- ⚠️ Tên, số áo, hình cầu thủ và logo đội thuộc bản quyền NFL/NFLPA — dùng làm cảm hứng, tránh in trực tiếp.

### Sự kiện lớn (tin 🏆, không có trang riêng)

App kiểm tra ESPN **mỗi giờ (phút 15)** và báo Telegram khi xong một trận chung kết hoặc có đội vô địch: MLB (World Series từng trận; vô địch AL/NL), NBA Finals, NHL Stanley Cup Final, NFL (Super Bowl; vô địch AFC/NFC). Giờ yên lặng 22:00–7:00 vẫn áp dụng: tin giữ lại và gửi lúc 7:15. Tin cũng hiện ở **Tin mới**.

- Thêm/bớt giải và vòng trong `backend/config/events.yaml` (`games: true` = báo từng trận, `false` = chỉ báo khi có đội thắng).
- Lịch: `make install-events` / `make uninstall-events`; chạy ngay: `make events-now`; log `backend/data/logs/events.log`. Bật/tắt ở **Cài đặt → Sự kiện lớn (mỗi giờ)**.
- Tên đội, logo và chữ "World Series" là thương hiệu của giải — dùng làm cảm hứng.

### Việc của tôi (`/work`)

Đánh dấu ngách hoặc listing bằng nút trạng thái (có ở Trend Radar, Watchlist, Etsy bứt phá, Bán chạy, Phân tích ngách): **💡 Ý tưởng → 🎨 Đang thiết kế → ✅ Đã đăng**, hoặc **⏸ Bỏ qua**, kèm ghi chú. Trang này gom tất cả theo trạng thái.

- Ngách/listing **Đã đăng** hoặc **Bỏ qua** sẽ **không có tin mới / Telegram** nữa.

### Watchlist — "Ngách đang theo dõi" (`/watchlist`)

Các keyword bạn theo dõi (hiện: football mom, game day, pickleball, hockey mom, basketball mom, fantasy football). Etsy, Google gợi ý và Etsy bứt phá dùng danh sách này để quét.

- Ô **Keyword mới** → Theo dõi. Mỗi keyword tốn thêm vài request Etsy/lần quét.
- Mỗi thẻ keyword: điểm, **ngách con** (bấm được), số mẫu **Super Breakout / Steady Grower** kèm ảnh, nút **Xem chi tiết**, **Xem listing** (mở Etsy bứt phá lọc sẵn), **Bỏ theo dõi**, số tin trong 7 ngày.
- Mục **Shop đang theo dõi**: các shop bạn ☆ ở trang Shop — +đơn 7/30 ngày, tổng đơn, +yêu thích 7 ngày.
- Keyword khớp **nguyên từ**: `nurse` không khớp "nursery"; số nhiều vẫn khớp ("football moms").

### Listing Signals — "Etsy bứt phá" (`/signals`)

Mẫu áo **mới đăng (≤ 30 ngày)** của shop Mỹ đang tăng lượt xem/lượt lưu nhanh, theo dõi mỗi ngày đến 45 ngày tuổi.

| Trạng thái | Ý nghĩa |
| --- | --- |
| Super Breakout | ≤ 14 ngày tuổi, ≥ 5 lượt lưu/ngày (tăng đều), DSR ≥ 15% |
| Steady Grower | ≥ 2 lượt lưu/ngày (tăng đều), DSR ≥ 5% |
| Graduated | ≥ 30 ngày tuổi, ≥ 30 lượt lưu, vẫn tăng |
| Calibrating | mới phát hiện, cần ≥ 2 lần quét để tính mức tăng |

- **Đều +n/ngày** = lượt lưu mỗi ngày tính trên 7 ngày, **đã trừ phần tăng dồn vào 1 ngày**. Khi đủ ≥ 3 lần quét trong 7 ngày, các ngưỡng "lượt lưu/ngày" ở bảng trên so với số này (trước đó dùng mức tăng 1 ngày).
- **⚡ Spike 1 ngày**: hơn 60% lượt lưu tăng gần đây đến trong 1 ngày — có thể chỉ là đột biến; theo dõi thêm vài ngày trước khi làm theo.
- **DSR** = lượt lưu mới ÷ lượt xem mới trong 7 ngày (tỉ lệ người xem lưu lại). Tính trên 7 ngày vì Etsy chỉ cập nhật lượt xem 1–2 ngày/lần.
- **Sparkline** "Lưu 14 ngày": đường lên đều là tốt; một bậc thang duy nhất thường là spike.
- Lọc theo **Keyword** (Watchlist), tuổi listing; sắp xếp theo Δ lượt lưu, **Tăng đều (trừ spike)**, DSR, Δ lượt xem, mới nhất.
- Ngưỡng spike chỉnh ở mục `momentum:` trong `backend/config/listing_signals.yaml`.
- Listing bán **file thiết kế** (PNG/SVG, mockup, digital download, DTF transfer) bị loại.
- Bấm ảnh để phóng to; tag dưới thẻ dẫn sang Trend Radar.

### Shop Etsy — "Shop đang ra đơn" (`/shops`)

Shop Etsy ở Mỹ app thấy qua các lần quét. App chụp **tổng đơn đã bán** của shop mỗi ngày.

- **+Đơn 7 / 30 ngày** = tổng đơn hôm nay − tổng đơn 7/30 ngày trước. Chưa đủ ngày → kèm "(n ngày)"; chưa đủ dữ liệu → "—".
- **Nhịp** ▲▼ % (dòng nhỏ dưới +Đơn 7 ngày): tốc độ bán 7 ngày qua so với 7 ngày trước. Chỉ tính khi tuần trước ≥ 10 đơn (shop nhỏ 1 → 15 đơn sẽ thành +1.400% vô nghĩa).
- **≈ $ 7 ngày** = đơn 7 ngày × giá trung vị các listing của shop — **ước tính**, không phải doanh thu thật.
- **+N mẫu** (dòng nhỏ dưới Listing): số listing shop thêm trong 7 ngày. Shop vừa **tung nhiều mẫu vừa tăng đơn** đang thử design bán được — xem sản phẩm mới nhất của họ. Shop tạm nghỉ (0 listing) không bị tính là tung mẫu khi mở lại.
- **30 ngày**: đường tổng đơn theo ngày.
- **Đơn/listing** = tổng đơn ÷ số listing đang bán (shop ít listing bán nhiều = mẫu mạnh).
- Tìm theo ngách (ví dụ `game day`), lọc tổng đơn, số listing, đơn/listing, năm mở shop, rating; lọc nhanh: Đang lên 7 ngày, **Đang tăng tốc**, **Đang tung mẫu**, Shop mới 2025–2026, Ít listing bán nhiều, Shop lớn. Sắp xếp thêm: **Tăng tốc**, **≈ Doanh thu 7 ngày**, **Tung mẫu 7 ngày**.
- **☆** → theo dõi shop (hiện ở Watchlist, cập nhật mỗi lần quét, có tin 🏪).
- Bấm tên shop → biểu đồ tổng đơn theo ngày, Nhịp, ≈ doanh thu 7 ngày, +Mẫu 7 ngày + sản phẩm của shop.
- Bắt đầu thu thập từ 09/10/2026; số **+đơn 7 ngày** đủ chuẩn từ khoảng 16/10/2026.

### Đối thủ Shopify (`/competitors`)

Theo dõi shop POD/DTC chạy **Shopify** của đối thủ: app đọc danh sách sản phẩm công khai của shop (`/products.json`, không cần tài khoản) ở mỗi lần quét 8:00/20:00.

- Dán địa chỉ shop (vd `shopabc.com` hoặc link bất kỳ của shop) → **+ Theo dõi shop**. Shop không chạy Shopify sẽ báo lỗi ngay.
- Lần đầu thêm, toàn bộ sản phẩm hiện có được lưu **làm mốc** (không tính là mới). Từ lần quét sau, sản phẩm xuất hiện thêm có nhãn **Mới**.
- Cột trái: các shop, số **+N** = mẫu mới trong 7 ngày, số sản phẩm, lần quét gần nhất (đỏ = lỗi). ✕ = bỏ theo dõi (xoá dữ liệu shop).
- Bên phải: sản phẩm của shop, tab **Mới 7 ngày** / **Tất cả**; mỗi thẻ có giá, loại, tag, nhãn 🔴/🟡 thương hiệu theo tên sản phẩm. Bấm ảnh/tên → mở trang sản phẩm.
- Tin 🛍️ (im lặng) khi một lần quét thấy shop ra ≥ 3 mẫu mới.
- Đọc tối đa 1.000 sản phẩm/shop/lần quét, chậm rãi 1,5 giây/lần gọi. Chỉnh trong `backend/config/shopify.yaml`.
- Dùng để biết đối thủ đang thử chủ đề gì — **không sao chép design**.

### Bán chạy — "Best Sellers" (`/products`)

Sản phẩm Etsy bán chạy theo từng keyword trong Watchlist, xếp theo mức tăng gần đây (reviews/lượt lưu/lượt xem mỗi tuần).

- Nhãn **🔥 Hot**: top 10% tăng nhanh nhất trong nhóm cùng loại áo.
- Lọc theo keyword, loại áo, **tuổi listing** (≤ 30/60/90 ngày); ẩn sản phẩm có thể có bản quyền (viền đỏ tía "đừng sao chép").
- **Lọc nhanh "Listing mới đang chạy"**: đăng ≤ 30 ngày, xếp theo tăng trưởng 7 ngày — design mới mà đã bán được, thị trường chưa bão hoà. "Mới trong 90 ngày" tương tự.
- Sparkline **14 ngày** trên mỗi thẻ (theo chỉ số đang dùng: reviews/lượt xem/lượt lưu).
- Velocity/🔥 cần ≥ 2 lần quét cách nhau ≥ 3 ngày.

### Tin mới (`/alerts`)

Các phát hiện sau mỗi lần quét. Số trên menu = số tin chưa đọc; mở trang là đánh dấu đã đọc.

| Tin | Khi nào | Chuông Telegram |
| --- | --- | --- |
| 🚀 Ngách bứt phá | ngách trong Watchlist (hoặc ngách con) điểm ≥ 60 và tăng > 20% | có |
| 🔥 Etsy bứt phá | listing thành Super Breakout (mọi ngách) | có |
| 🔥 Etsy bứt phá | listing thành Steady Grower (ngách trong Watchlist) | im lặng |
| ⭐ Sản phẩm hot | sản phẩm của keyword Watchlist vừa có nhãn 🔥 | im lặng |
| 🏪 Shop tăng tốc | shop đang theo dõi bán ≥ 30 đơn/7 ngày và ≥ 1,5× tuần trước | im lặng |
| 🧭 Ngách mới nổi | ngách mới vào top 10 trang Ngách mới nổi, không dính thương hiệu; tối đa 3 tin/lần quét | im lặng |
| 🛍️ Đối thủ Shopify ra mẫu mới | shop Shopify đang theo dõi có ≥ 3 sản phẩm mới trong 1 lần quét | im lặng |
| 🏆 Sự kiện lớn | trận chung kết xong (World Series, NBA Finals, Stanley Cup Final, Super Bowl) và đội vô địch — kể cả vô địch AL/NL, AFC/NFC; kiểm tra mỗi giờ | có |
| 🗯️ Khoảnh khắc NFL | tìm kiếm NFL ≥ 20.000 lượt trên Google Mỹ (quét mỗi giờ); tối đa 2 tin/24 giờ | có |
| 🏈 Cầu thủ NFL tiềm năng | cầu thủ tuần gần nhất đã đá đủ có tiềm năng làm áo ≥ 85; tối đa 3 cầu thủ/tuần thi đấu, mỗi người 1 lần | có |

**☀️ Hôm nay làm gì** — 1 tin mỗi sáng (lần quét 8:00): dịp lễ sắp tới cần làm/sắp hạn đặt hàng, 3 ngách nên làm (cơ hội cao, chưa đánh dấu Đã đăng/Bỏ qua, không dính thương hiệu), cầu thủ NFL nổi bật + khoảnh khắc hot 24 giờ, việc đang thiết kế ≥ 5 ngày / ý tưởng ≥ 7 ngày chưa cập nhật, số tin chưa đọc. Xem trước: `make brief-now` (gửi luôn: `make brief-now SEND=1`).

**Telegram — chống spam**

- Mỗi lần quét **1 thông báo** (album tối đa 5 ảnh, danh sách trong chú thích, "… và N tin khác").
- **Giờ yên lặng 22:00–7:00**: tin giữ lại, gửi ở lần quét sáng.
- Mỗi ngách/sản phẩm/shop chỉ báo 1 lần trong 7 ngày, trừ khi lên mức cao hơn.
- **Tổng kết tuần**: sáng thứ Hai (lần quét đầu tuần) — ngách tăng mạnh 7 ngày, Watchlist, top shop, dịp sắp tới, số tin tuần qua.
- Nút **Gửi tin thử** trên trang để kiểm tra kết nối. Cài lại bot: `make telegram-setup`.
- Ngưỡng chỉnh trong `backend/config/alerts.yaml`.

### Lịch mùa vụ (`/calendar`)

Các dịp bán hàng ở Mỹ (Halloween, Black Friday–Cyber Monday, 11.11, 12.12, Christmas, Valentine, Mother's Day…) với mốc cần làm, tính ngược từ ngày lễ với 10 ngày fulfillment POD:

- **Dải 60 ngày tới** (đầu trang): mỗi dịp một hàng — vạch xanh nhạt = thời gian chuẩn bị (từ lúc nên thiết kế đến ngày sự kiện), vạch đen = sự kiện, **▲** = hạn lên sản phẩm, **vạch đỏ** = hạn chót khách đặt hàng. Bấm tên dịp → nhảy tới thẻ chi tiết.
- **Ngách mới nổi khớp dịp** (trong thẻ): ngách đang lên trên trang Ngách mới nổi có chứa từ khoá của dịp (vd Thanksgiving → "vintage thanksgiving", "family turkey trot") — bấm để xem.
- Giai đoạn: **Sắp tới → 🎨 Thiết kế → 🚀 Lên sản phẩm → 📈 Đẩy mạnh → ⏰ Quá hạn đặt hàng → 🔥 Cao điểm → Hết mùa**; giai đoạn hiện tại hiện bằng nhãn kèm lời khuyên. Hạn đặt hàng = ngày lễ − 10 ngày fulfillment − 3 ngày dự phòng.
- **Ý tưởng ghép ngách**: dịp × keyword Watchlist (ví dụ "halloween football mom"); bấm **Theo dõi** để đưa vào Watchlist.
- Chỉnh danh sách dịp và số ngày fulfillment trong `backend/config/us_calendar.yaml`.

### Cài đặt (`/settings`)

- **Watchlist keyword**: danh sách hiện tại, bấm để mở trang chi tiết, xóa keyword (thêm keyword ở trang Watchlist).
- **Nguồn dữ liệu**: bật/tắt từng nguồn (Etsy, Google gợi ý, Google xu hướng ngày, Etsy bứt phá, Etsy đếm cạnh tranh, NFL (ESPN)), trạng thái lần quét gần nhất. Nút **Quét ngay**.
- **Lịch sử quét**: từng lần quét, nguồn, số bản ghi, lỗi (nếu có).

Khối **"Bản in hôm nay"** ở đáy menu trái: 1 dòng tóm tắt (ví dụ "8 nguồn ổn · 2 giờ trước"); bấm để xem từng nguồn quét lần cuối khi nào. Chữ **vàng** = có nguồn lỗi hoặc chưa cài — khi đó khối tự mở ra.

---

## 3. Cấu hình và xử lý sự cố

| File | Chỉnh gì |
| --- | --- |
| `backend/.env` | Etsy API key, Telegram token/chat, địa chỉ app, thư mục sao lưu (không chia sẻ file này) |
| `backend/config/ip_terms.yaml` | Danh sách thương hiệu/tên riêng cho kiểm tra rủi ro |
| `backend/config/events.yaml` | Các giải/vòng chung kết được báo 🏆 |
| `backend/config/alerts.yaml` | Ngưỡng tin, số tin mỗi thông báo, giờ yên lặng |
| `backend/config/listing_signals.yaml` | Truy vấn Etsy bứt phá, ngưỡng Super Breakout / Steady Grower, phạt spike (`momentum:`) |
| `backend/config/shopify.yaml` | Đối thủ Shopify: số trang đọc, tốc độ gọi, số mẫu mới để báo 🛍️ |
| `backend/config/topics.yaml` | Ngách mới nổi: số listing/shop tối thiểu, mức gộp, từ chung bị bỏ, tin 🧭 |
| `backend/config/us_calendar.yaml` | Dịp lễ, ngày fulfillment |
| `backend/config/pod_filter.yaml` | Từ loại khỏi Trend Radar |

| Vấn đề | Cách xử lý |
| --- | --- |
| Không mở được localhost:3737 | `make up`; xem `backend/data/logs/frontend.log` và `backend.log` |
| Điện thoại không vào được | Mac đang bật? Tailscale bật trên cả hai máy, cùng tài khoản? |
| Trang báo "Không tải được dữ liệu" | Backend tắt: `make restart` |
| Không thấy tin Telegram | Tin im lặng không hiện thông báo → mở chat với bot; kiểm tra bằng nút **Gửi tin thử** ở Tin mới |
| Lần quét lỗi | `make daily-status`; xem `backend/data/logs/daily-scan.log` |
| Cần khôi phục dữ liệu | `make down`, chép một bản trong `backend/data/backups/` đè lên `backend/data/radar.db`, `make up` |
