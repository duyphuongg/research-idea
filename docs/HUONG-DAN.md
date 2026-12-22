# POD Trend Radar — Hướng dẫn sử dụng

Cập nhật: 22/12/2026

POD Trend Radar tìm ngách áo (t-shirt, sweatshirt, hoodie) đang lên ở thị trường Mỹ, mẫu Etsy đang bứt phá và shop đang ra đơn, rồi báo về Telegram. App chạy trên VPS (từ 08/12/2026), tự quét 2 lần/ngày lúc **8:00** và **20:00**.

**Nguồn dữ liệu** (chỉ thị trường Mỹ):

- **Etsy** (API chính thức): listing áo bán chạy theo từng keyword trong Watchlist, listing mới đăng để tìm mẫu bứt phá, thông tin shop (tổng đơn đã bán, số listing, rating).
- **Google gợi ý tìm kiếm**: cụm người Mỹ hay gõ sau "<keyword> shirt / hoodie / sweatshirt" → ngách con.
- **Google xu hướng ngày**: chủ đề đang nổi trong ngày ở Mỹ.
- **Pinterest Trends** (từ 10/12/2026, trang công khai, không cần tài khoản): % tăng tìm kiếm trên Pinterest Mỹ theo tuần/tháng/năm — tra cho từ khoá Watchlist và ~300 từ khoá áo điểm cao nhất, cùng 4 danh sách đang tăng của Pinterest (400 từ, chỉ giữ từ hợp làm áo).

Amazon đã gỡ khỏi app (09/10/2026). Sau mỗi lần quét: chấm điểm ngách → tìm tin đáng báo → gửi 1 thông báo Telegram → sao lưu database.

---

## 1. Cách chạy

Thường ngày **không cần gõ lệnh**: app luôn chạy trên VPS và tự quét lúc 8:00/20:00 (giờ Việt Nam). Mở https://207-211-166-68.sslip.io từ máy tính hoặc điện thoại, đăng nhập user `radar` và mật khẩu đã đặt. Mac không cần bật.

**Trên VPS** (SSH vào, chạy trong `/home/ubuntu/pod-radar/backend`)

| Việc | Lệnh |
| --- | --- |
| Quét ngay, không chờ 8:00/20:00 | `sudo systemctl start --no-block pod-radar-scan` (~8–12 phút, tốn quota Etsy) |
| Lần quét kế tiếp | `systemctl list-timers pod-radar-scan.timer` |
| Log quét gần nhất | `tail -n 25 data/logs/daily-scan.log` |
| Trạng thái app | `systemctl status pod-radar-api pod-radar-ui caddy` |
| Khởi động lại app | `sudo systemctl restart pod-radar-api pod-radar-ui` |
| Sao lưu database ngay | `.venv/bin/python scripts/daily_scan.py --backup-only` |
| Xem trước tin tổng kết tuần (gửi thật vào Telegram) | `.venv/bin/python scripts/digest_now.py` |

- **Cập nhật app**: push lên `main`, VPS tự cập nhật trong ~5 phút. Không sửa code trực tiếp trên VPS (lần cập nhật sau sẽ ghi đè). Chi tiết: `deploy/VPS.md`.
- **Sao lưu**: sau mỗi lần quét, 1 bản/ngày trong `data/backups/` (nén `.db.gz`, ~45 MB/bản), giữ 3 bản gần nhất (`BACKUP_KEEP` trong `backend/.env` để đổi).

**Trên máy cá nhân** (chỉ khi sửa code, chạy trong thư mục dự án `research-idea`)

- `make up` bật app ở http://localhost:3737, `make down` tắt, `make restart` khởi động lại. Dữ liệu là bản trên máy đó, không phải dữ liệu của VPS.
- Trùng cổng với app khác: `make down && make up UI_PORT=4000` hoặc `API_PORT=8030`.
- **Không quét từ máy cá nhân**: không dùng `make scan-now`, `make install-daily`, `make up CATCHUP_HOURS=…` hay nút **Quét ngay** trên bản local. Hai máy dùng chung Etsy key sẽ cùng hết quota.

---

## 2. Các menu

Thanh menu trên cùng (từ 10/12/2026) chia theo nguồn dữ liệu; nhóm đang mở có thêm hàng menu con bên dưới:

- **Etsy** — Mẫu đang lên, Bán chạy, Shop Etsy, Ngách mới nổi, Công cụ tag.
- **Pinterest** — Từ khoá trên Pinterest (`/pinterest`).
- **Shopify** — Đối thủ Shopify.
- **Từ khoá** — Từ khoá đang lên (mọi nguồn), Google (chỉ từ khoá từ gợi ý Google).
- **Nghiên cứu** — Phân tích ngách, Lịch mùa vụ.

Bấm logo để về **Tổng quan**. Góc phải: **Tin mới** (chuông, số tin chưa đọc), **Việc của tôi**, **Watchlist**, chấm **trạng thái nguồn** và **Cài đặt**. Trên điện thoại mọi mục nằm trong nút **Menu**.

**Trang Tổng quan (trang chủ `/`)** gom trên một màn hình:
- Sự kiện bán hàng gấp nhất (đếm ngược, việc nên làm, các mốc đăng mẫu / chạy quảng cáo / gửi hàng còn phía trước).
- Số tin mới chưa đọc, việc đang làm, mẫu mới của đối thủ Shopify.
- 8 mẫu áo Etsy được lưu nhanh nhất (Mới bứt phá trước, rồi Tăng đều). Mẫu, từ khoá, ngách dính thương hiệu vẫn hiện, kèm nhãn 🔴 Thương hiệu / 🟡 Cần kiểm tra.
- 6 từ khoá nên làm: điểm cơ hội cao nhất, chỉ lấy từ khoá đã có ≥ 100 mẫu trên Etsy (có người mua thật), kèm lý do.
- 4 ngách mới nổi và 5 shop Etsy đã bán ≥ 30 đơn/tuần mà đang tăng ≥ 20% so với tuần trước.

**Gợi ý thứ tự mỗi sáng**

0. **Tổng quan** — xem nhanh, bấm vào mục nào đáng làm.
1. **Tin mới** / tin ☀️ Hôm nay làm gì — có gì đáng chú ý.
2. **Ngách mới nổi** → tab *Mới vào tuần này* — chọn 1–2 ngách, bấm **Phân tích ngách**.
3. **Mẫu Etsy đang lên** → mặc định xếp *Lưu nhanh nhất* — xem design thật trong ngách đó, cẩn thận với mẫu có ⚡ Dồn vào 1 ngày.
4. **Shop Etsy** → lọc nhanh *Đang tăng tốc* / *Đang tung mẫu*; **Đối thủ Shopify** → tab *Mới 7 ngày* — đối thủ vừa ra mẫu gì.
5. Đưa ý tưởng vào **Việc của tôi**.

### Từ khoá đang lên (`/trends`)

Danh sách ngách xếp theo **điểm 0–100** cho thị trường Mỹ.

- **Điểm** = nhu cầu (lượt xem Etsy, gợi ý Google…) + đà tăng (so với tuần trước) − cạnh tranh (số listing trên Etsy). Thước chấm halftone cạnh điểm.
- **Tăng trưởng** ▲▼: so với 7–30 ngày trước (cần vài tuần dữ liệu mới có).
- **Nguồn**: chấm màu cho biết ngách có từ đâu (cyan = Etsy, vàng = Google).
- Khối **Sắp tới**: các dịp lễ gần nhất từ Lịch mùa vụ.
- Bộ lọc: **Nguồn**, **Loại keyword** (Seed + khám phá / Chỉ seed / Chỉ ngách khám phá), **Chỉ POD** (ẩn cụm không phải nhu cầu mua áo).
- **Gộp từ cùng ý** (bật sẵn): "christmas shirt", "christmas sweatshirt", "christmas crewneck"… gộp thành một dòng (từ khoá điểm cao nhất, dòng "Cùng ý:" liệt kê phần còn lại); từ khoá chỉ gồm từ chung (loại áo, "gift", "comfort color", "embroidered"…) bị ẩn vì là tag SEO, không phải ý tưởng. Danh sách từ chung dùng chung với trang Chủ đề: `backend/config/topics.yaml` → `generic_words`. Tắt ô này để xem danh sách đầy đủ.
- **Cạnh tranh**: tổng số listing Etsy cho "<ngách> shirt" — Thấp (< 10.000), Vừa (< 50.000), Cao. Có cho keyword Watchlist và khoảng 30 ngách con điểm cao nhất (cập nhật mỗi 3 ngày).
- Sắp xếp **Cơ hội** = độ hot (nhu cầu + đà tăng) × độ ít cạnh tranh — ngách đang lên mà ít đối thủ lên đầu.
- Bấm tên ngách → **trang chi tiết**: 5 chỉ số, biểu đồ theo nguồn, keyword liên quan (ngách con/cha), sản phẩm Etsy.
- Nút **Theo dõi** → đưa ngách vào Watchlist. Link **Phân tích** → trang Phân tích ngách.
- Trang **Từ khoá trên Pinterest** (menu Pinterest, `/pinterest`, từ 10/12/2026): từ khoá có số trên Pinterest Mỹ, cột **Tháng** / **Năm** = % tăng so với tháng / năm trước (Pinterest giới hạn ở >+10000%), cột **Giai đoạn**: Mới nổi (năm tăng ≥ 1.000%), Đang tăng (tháng tăng ≥ 20%, tuần không giảm), Đỉnh (tháng tăng nhưng tuần giảm), Giảm, Ổn định. Bấm từ khoá → công cụ Nghiên cứu tag. Pinterest chỉ có số cho từ khoá đủ nhiều người tìm (khoảng 1/8 từ khoá của app); từ không có số được tra lại sau 7 ngày. Số liệu Pinterest trễ vài ngày (dòng đầu ghi tuần kết thúc ngày nào).
- Pinterest cũng góp vào **Điểm**: % tăng theo tháng là một nguồn đà tăng (không tính vào nhu cầu nếu từ khoá đã có nguồn khác).

### Ngách mới nổi (`/topics`)

Chủ đề nhỏ trên Etsy đang được **lưu nhiều lên ở nhiều shop cùng lúc**. Tính lại sau mỗi lần quét (8:00/20:00).

- **Cách gom**: mỗi tag bỏ từ chung (shirt, tee, gift, women…) → "Black Cat Shirts" thành "black cat"; listing cùng tag gom thành một ngách. Hai ngách chung ≥ 60% listing thì gộp (hiện "cùng nhóm: …").
- Chỉ tính ngách có **≥ 5 listing của ≥ 3 shop**, và **không listing nào chiếm quá nửa** lượt lưu tăng — một listing viral không phải ngách. Listing có bản quyền và file thiết kế bị loại.
- **Tốc độ lưu** (dãy chấm + số ×): 1× = listing trung bình, 4.5× = gấp 4,5 lần; đủ 10 chấm từ 5×. Ngách ít listing bị kéo về mức trung bình, nên điểm cao là đáng tin.
- **Lưu 7 ngày**: tổng lượt lưu cả nhóm tăng trong 7 ngày. **So tuần trước** ▲▼: đang tăng tốc hay chậm lại.
- **Listing · shop**: quy mô — càng nhiều shop cùng lên, càng là xu hướng thật.
- Nhãn **Mới**: không có trong danh sách 7 ngày trước — đáng xem nhất (tab *Mới vào tuần này*).
- **🔴 Thương hiệu**: tên ngách dính nhãn hiệu (Disney, Mickey…) — vẫn hiện kèm nhãn; tick *Ẩn ngách có nhãn 🔴* nếu muốn ẩn.
- 3 ngách đầu hiện thẻ lớn kèm 4 ảnh mẫu; từ hạng 4 là danh sách gọn. Bấm ảnh → mở listing trên Etsy.
- **Phân tích ngách →** mở trang Phân tích ngách; **+ Theo dõi** → đưa vào Watchlist.
- Tin 🧭 **Ngách mới nổi** (im lặng) khi ngách mới vào top 10, tối đa 3 tin mỗi lần quét.
- Ngưỡng chỉnh trong `backend/config/topics.yaml`.

**Trang chi tiết ngách** (bấm tên ngách, `/topics/<tên>`):
- **Vòng đời**: Mới thấy (xuất hiện ≤ 3 ngày) → Đang lên → Đã xác nhận (có mặt ≥ 5/7 ngày gần đây) → Hạ nhiệt (tốc độ lưu thấp hơn 80% đỉnh tuần này, hoặc lượt lưu giảm ≥ 20% so tuần trước). Dòng mô tả dưới tên ngách gợi ý nên làm gì ở giai đoạn đó.
- **Thay đổi từ lần trước**: số mẫu mới vào / rời ngách so với lần quét trước (có từ ngày 05/12/2026 — trước đó app chỉ lưu 8 mẫu mỗi ngách).
- Biểu đồ tốc độ lưu theo ngày, tối đa 60 mẫu được lưu nhiều nhất (tab *Mới vào*), shop bán ngách đó, tag hay đi kèm (bấm để phân tích), mẫu vừa rời ngách.

### Công cụ tag (`/tools`)

Không cần AI — so với tag của ~47.000 mẫu áo Etsy app đang theo dõi.
- **Chấm bộ tag**: dán tối đa 13 tag → mỗi tag được xếp *Tốt* (mẫu bán tốt có dùng), *Yếu* (ít mẫu dùng / chưa mẫu bán tốt nào dùng) hoặc *Nên thay* (quá 20 ký tự, trùng số ít/số nhiều với tag khác, dính thương hiệu 🔴). Điểm /100: đủ 13 tag tốt = 100. Bên trái có **tag nên cân nhắc thêm** (hay đi cùng tag của bạn trong mẫu bán tốt) — bấm để thêm.
- **Nghiên cứu một tag**: số mẫu dùng / mẫu bán tốt dùng, tag hay đi kèm, các mẫu bán tốt dùng tag đó. **Mẫu bán tốt** = Mới bứt phá, Tăng đều hoặc Bán ổn định. Tra "dog mom" tính cả mẫu có tag chứa cụm đó ("dog mom shirt", "funny dog mom"…).
  - **Lượt lưu mới 30 ngày**: mỗi cột là tổng lượt lưu mới trong một ngày quét, cộng trên mọi mẫu dùng tag. Dòng trên biểu đồ so nửa sau với nửa đầu (+% = tag đang được quan tâm hơn). Cần ít nhất 3 ngày quét. Số mẫu được theo dõi thay đổi theo ngày, nên chỉ đọc chiều lên/xuống, đừng đọc con số tuyệt đối.
  - **Gợi ý tiêu đề**: 3 tiêu đề Etsy (≤ 140 ký tự) ghép từ tag và các cụm hay đi kèm, đã bỏ cụm dính thương hiệu 🔴. Bấm *Copy* rồi sửa cho khớp mẫu.
- **Bộ tag đã lưu** (dưới ô dán tag): đặt tên rồi *Lưu* để giữ bộ tag dùng lại cho mẫu sau; bấm tên để mở lại, *Lưu đè* để cập nhật bộ đang mở. Có từ 2 bộ trở lên thì mở **So sánh 2 bộ tag**: chọn hai bộ để xem tag có ở cả hai và tag chỉ bộ nào có.

### Phân tích ngách (`/niche`)

Nhập một keyword (hoặc bấm chip Watchlist) để xem trong một trang:

- **Cạnh tranh**: tổng listing Etsy theo áo thun / sweatshirt / hoodie và mức Thấp/Vừa/Cao.
- **Giá tham khảo**: giá thấp (p25) / trung vị / cao (p75) theo loại áo của listing shop Mỹ trong ngách, và giá trung vị của hàng bứt phá — dùng để đặt giá TikTok Shop.
- **Top Tags**: tag các listing trong ngách dùng nhiều nhất, số listing bứt phá dùng tag, nhãn **🔥 nổi** khi tag xuất hiện ở hàng bứt phá nhiều hơn bình thường. Lọc theo loại áo.
- **Bộ 13 tag**: 13 tag tốt nhất (≤ 20 ký tự, bỏ trùng số ít/số nhiều, ưu tiên tag của hàng bứt phá). Nút **Copy tag** (`a, b, c`) và **Copy #hashtag** (cho TikTok).
- **Cụm từ cho tiêu đề**: các cụm nhiều từ nên có trong tiêu đề sản phẩm.
- **Kiểm tra thương hiệu**: mỗi tag có nhãn 🔴 Thương hiệu (đừng dùng) hoặc 🟡 Cần kiểm tra. Bộ 13 tag và cụm từ tiêu đề **tự loại tag 🔴** (hiện danh sách đã loại). Ô **Kiểm tra câu chữ**: dán câu định in (mỗi dòng 1 câu) → app báo rủi ro.
  - App so với danh sách tự nhập trong `backend/config/ip_terms.yaml`: tên giải/sự kiện (NFL, Super Bowl, World Series…), thương hiệu, nhân vật, người nổi tiếng, khẩu hiệu phổ biến. Tên đội và tên cầu thủ **không còn** được kiểm tra tự động (gỡ 03/12/2026) — muốn cảnh báo tên nào thì thêm vào file này.
  - USPTO không có API tra cứu miễn phí nên đây **không thay thế** tra cứu chính thức — dùng link **Tra thêm trên USPTO** cho câu quan trọng. Thêm/bớt từ trong `backend/config/ip_terms.yaml`.
- "Hàng bứt phá" ở đây gồm Super Breakout, Steady Grower và Graduated.

### Việc của tôi (`/work`)

Đánh dấu ngách hoặc listing bằng nút trạng thái (có ở Trend Radar, Watchlist, Etsy bứt phá, Bán chạy, Phân tích ngách): **💡 Ý tưởng → 🎨 Đang thiết kế → ✅ Đã đăng**, hoặc **⏸ Bỏ qua**, kèm ghi chú. Trang này gom tất cả theo trạng thái.

- Ngách/listing **Đã đăng** hoặc **Bỏ qua** sẽ **không có tin mới / Telegram** nữa.

### Watchlist — "Ngách đang theo dõi" (`/watchlist`)

Các keyword bạn theo dõi (hiện: football mom, game day, pickleball, hockey mom, basketball mom, fantasy football). Etsy, Google gợi ý và Etsy bứt phá dùng danh sách này để quét.

- Ô **Keyword mới** → Theo dõi. Mỗi keyword tốn thêm vài request Etsy/lần quét.
- Mỗi thẻ keyword: điểm, **ngách con** (bấm được), số mẫu **Super Breakout / Steady Grower** kèm ảnh, nút **Xem chi tiết**, **Xem listing** (mở Etsy bứt phá lọc sẵn), **Bỏ theo dõi**, số tin trong 7 ngày.
- Mục **Shop đang theo dõi**: các shop bạn ☆ ở trang Shop — +đơn 7/30 ngày, tổng đơn, +yêu thích 7 ngày.
- Keyword khớp **nguyên từ**: `nurse` không khớp "nursery"; số nhiều vẫn khớp ("football moms").

### Mẫu Etsy đang lên (`/signals`)

Mỗi thẻ có một số to: **lượt lưu mỗi ngày** (7 ngày, đã trừ đột biến khi đủ dữ liệu; mẫu mới thì là mức tăng 1 ngày). Bấm *Chi tiết số liệu* để xem lượt xem, lượt lưu, tỉ lệ lưu, tag. Mẫu có tên thương hiệu / nhân vật vẫn hiện, kèm nhãn 🔴 Thương hiệu hoặc 🟡 Cần kiểm tra ở góc ảnh. Nút "⋯" ở trang Từ khoá đang lên và Tổng quan gom các thao tác: xem chi tiết, phân tích ngách, thêm vào Watchlist, đặt trạng thái việc.

Mẫu áo **mới đăng (≤ 45 ngày)** của shop Mỹ đang tăng lượt lưu nhanh, theo dõi đến 60 ngày tuổi.

- **Nguồn mẫu** (từ 03/12/2026): (1) các từ khoá tìm kiếm trên Etsy và (2) **mẫu mới của ~600 shop bán chạy nhất + shop đang theo dõi** (tối đa 60 mẫu/shop mỗi lần quét). Trước đó chỉ có (1), và mỗi từ khoá chỉ thấy vài phút đăng bài gần nhất — app bỏ sót phần lớn mẫu mới (so với podtrends: thấy 2/13 mẫu top).
- Mẫu **quá 7 ngày tuổi mà < 0,3 lượt lưu/ngày** thì ngừng cập nhật (mẫu nguội); mẫu đang lên luôn được giữ.
- Tự dừng đọc shop khi Etsy chỉ còn < 800 lượt gọi trong ngày (hạn mức 5.000/ngày). Chỉnh trong `backend/config/listing_signals.yaml`.

| Trạng thái | Ý nghĩa |
| --- | --- |
| Mới bứt phá | ≤ 14 ngày tuổi, ≥ 5 lượt lưu/ngày (tăng đều), tỉ lệ lưu ≥ 5% |
| Tăng đều | ≥ 2 lượt lưu/ngày (tăng đều), tỉ lệ lưu ≥ 3%; hoặc ≥ 5 lượt lưu/ngày dù tỉ lệ lưu thấp (từ 08/12/2026) |
| Bán ổn định | ≥ 30 ngày tuổi, ≥ 30 lượt lưu, vẫn ≥ 1 lượt lưu/ngày (bán đều, không còn tăng nhanh) |
| Đang đo | mới phát hiện, cần ≥ 2 lần quét để tính mức tăng |

Etsy chỉ cập nhật lượt xem 1–2 ngày một lần, nên mẫu mới tìm thấy thường chưa có tỉ lệ lưu: khi đó app xếp loại chỉ theo lượt lưu/ngày. Ngưỡng tỉ lệ lưu được hạ từ 15%/5% xuống 5%/3% ngày 04/12/2026 vì dữ liệu thật cho thấy mẫu tốt nhất chỉ đạt khoảng 10%.

- **Đều +n/ngày** = lượt lưu mỗi ngày tính trên 7 ngày, **đã trừ phần tăng dồn vào 1 ngày**. Khi đủ ≥ 3 lần quét trong 7 ngày, các ngưỡng "lượt lưu/ngày" ở bảng trên so với số này (trước đó dùng mức tăng 1 ngày).
- **⚡ Spike 1 ngày**: hơn 60% lượt lưu tăng gần đây đến trong 1 ngày — có thể chỉ là đột biến; theo dõi thêm vài ngày trước khi làm theo.
- **DSR** = lượt lưu mới ÷ lượt xem mới trong 7 ngày (tỉ lệ người xem lưu lại). Tính trên 7 ngày vì Etsy chỉ cập nhật lượt xem 1–2 ngày/lần.
- **Sparkline** "Lưu 14 ngày": đường lên đều là tốt; một bậc thang duy nhất thường là spike.
- **Bộ lọc** (từ 08/12/2026): loại áo, **dịp** (khớp từ chủ đề của dịp trong Lịch mùa vụ, ở tiêu đề hoặc tag), giá, lượt lưu mỗi ngày tối thiểu, tỉ lệ lưu tối thiểu, **Ẩn mẫu 🔴 thương hiệu** (mặc định tắt; không ẩn mẫu chỉ ghi tên phôi Comfort Colors / Gildan / Bella Canvas — chỉnh ở `ip_hide_ignore` trong `listing_signals.yaml`), **Tối đa 3 mẫu mỗi shop**. Bấm tên shop trên thẻ để chỉ xem mẫu của shop đó. Bộ lọc nằm trên địa chỉ trang nên gửi link là giữ nguyên.
- Lọc theo **Keyword** (Watchlist), tuổi listing; sắp xếp theo *Lưu nhanh nhất* (mặc định), **Vừa vào nhóm đang lên** (mẫu vừa vào nhóm Mới bứt phá / Tăng đều gần đây nhất lên đầu), **Đang nóng lên**, Δ lượt lưu, DSR, Δ lượt xem, mới nhất.
- **Đang nóng lên +n/ngày** (chip xanh trên thẻ): lượt lưu/ngày của 3 ngày gần nhất cao hơn 3 ngày trước đó n lượt — mẫu đang tăng tốc, chưa chắc đã to. Hiện khi n ≥ 2 và không phải spike. Có từ lần quét sau khi cập nhật 04/12/2026.
- **Tag hot trong mẫu bán tốt**: dải tag ở đầu trang, số = số mẫu bán tốt (Mới bứt phá, Tăng đều, Bán ổn định) dùng tag đó. Bấm để mở *Nghiên cứu một tag*.
- **Có ngày app không quét**: nếu trong 7 ngày qua có ngày máy tắt / không quét, trang báo ngày đó — các số "mỗi ngày" quanh ngày đó kém chính xác hơn.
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
- **Cột** (góc phải hàng lọc nhanh): bật/tắt cột hiển thị; máy nhớ lựa chọn này. *+Đơn 7 ngày* luôn hiện.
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
| ⭐ Sản phẩm hot | sản phẩm của keyword Watchlist vừa có nhãn 🔥; tối đa 3 tin/lần quét (tăng nhanh nhất) | im lặng |
| 🏪 Shop tăng tốc | shop đang theo dõi bán ≥ 30 đơn/7 ngày và ≥ 1,5× tuần trước | im lặng |
| 🧭 Ngách mới nổi | ngách mới vào top 10 trang Ngách mới nổi, không dính thương hiệu; tối đa 3 tin/lần quét | im lặng |
| 🛍️ Đối thủ Shopify ra mẫu mới | shop Shopify đang theo dõi có ≥ 3 sản phẩm mới trong 1 lần quét | im lặng |

**☀️ Hôm nay làm gì** — 1 tin mỗi sáng (lần quét 8:00): dịp lễ sắp tới cần làm/sắp hạn đặt hàng, 3 ngách nên làm (cơ hội cao, chưa đánh dấu Đã đăng/Bỏ qua, không dính thương hiệu), việc đang thiết kế ≥ 5 ngày / ý tưởng ≥ 7 ngày chưa cập nhật, số tin chưa đọc. Xem trước trên VPS, trong thư mục `backend`: `.venv/bin/python scripts/brief_now.py` (thêm `--send` để gửi luôn).

**Telegram — đang tạm tắt** (03/12/2026): `telegram_enabled: false` trong `backend/config/alerts.yaml` — không gửi tin sau lần quét, bản tin sáng hay tổng kết tuần; tin vẫn lưu ở trang này. Đổi thành `true` rồi push lên `main` để bật lại (cần token trong `backend/.env` trên VPS, cài bằng `.venv/bin/python scripts/telegram_setup.py` trong thư mục `backend`).

**Telegram — chống spam** (khi bật)

- Mỗi lần quét **1 thông báo** (album tối đa 5 ảnh, danh sách trong chú thích, "… và N tin khác").
- **Giờ yên lặng 22:00–7:00**: tin giữ lại, gửi ở lần quét sáng.
- Mỗi ngách/sản phẩm/shop chỉ báo 1 lần trong 7 ngày, trừ khi lên mức cao hơn.
- **Tổng kết tuần**: sáng thứ Hai (lần quét đầu tuần) — ngách tăng mạnh 7 ngày, Watchlist, top shop, dịp sắp tới, số tin tuần qua.
- Nút **Gửi tin thử** trên trang để kiểm tra kết nối. Cài lại bot trên VPS: `.venv/bin/python scripts/telegram_setup.py`, rồi `sudo systemctl restart pod-radar-api`.
- Ngưỡng chỉnh trong `backend/config/alerts.yaml`.

### Lịch mùa vụ (`/calendar`)

Các dịp bán hàng ở Mỹ (Halloween, Black Friday–Cyber Monday, 11.11, 12.12, Christmas, Valentine, Mother's Day…) với mốc cần làm, tính ngược từ ngày lễ với 10 ngày fulfillment POD:

- **Làm ngay** (đầu trang): số dịp và tên dịp đang ở từng giai đoạn — Thiết kế, Lên sản phẩm, Đẩy mạnh, Cao điểm. Bấm tên dịp → thẻ chi tiết. Dịp đang cao điểm có thêm gợi ý dịp cần chuẩn bị tiếp.
- **3 cách xem**: *Danh sách* (dải 60 ngày + thẻ chi tiết), *Lưới tháng* (12 tháng tới, mỗi tháng liệt kê dịp bắt đầu trong tháng, chấm màu = giai đoạn), *Lộ trình quý* (dải thời gian 91 ngày). Cách xem được giữ trên đường link (`?view=month`, `?view=quarter`).
- **Tiếp theo: chuẩn bị …** (trong thẻ dịp đang cao điểm, quá hạn đặt hàng hoặc đã qua): dịp lễ/sale kế tiếp (bỏ qua tháng nhận thức) và giai đoạn hiện tại của nó.
- Tháng nhận thức thêm 04/12/2026: American Heart Month (2), Mental Health Awareness Month, Military Appreciation Month (5), Alzheimer's & Brain Awareness Month (6), Childhood Cancer Awareness Month, Suicide Prevention Awareness Month (9), Down Syndrome Awareness Month, Bullying Prevention Month (10), Diabetes Awareness Month (11).
- **Dải 60 ngày tới** (cách xem Danh sách): mỗi dịp một hàng — vạch xanh nhạt = thời gian chuẩn bị (từ lúc nên thiết kế đến ngày sự kiện), vạch đen = sự kiện, **▲** = hạn lên sản phẩm, **vạch đỏ** = hạn chót khách đặt hàng. Bấm tên dịp → nhảy tới thẻ chi tiết.
- **Ngách mới nổi khớp dịp** (trong thẻ): ngách đang lên trên trang Ngách mới nổi có chứa từ khoá của dịp (vd Thanksgiving → "vintage thanksgiving", "family turkey trot") — bấm để xem.
- **Đang bán tốt cùng dịp** (trong thẻ, từ 08/12/2026): mẫu bán tốt (Mới bứt phá, Tăng đều, Bán ổn định) có tag về dịp hay đi kèm ý gì, ví dụ Christmas + retro / santa / family, số = số mẫu. Từ chỉ là tên khác của dịp (holiday, merry…, ≥ 70% số mẫu dùng nó thuộc dịp này) được bỏ; dịp sale TikTok không có mục này. Bấm để nghiên cứu tag; *Xem mẫu Etsy của dịp* mở trang Mẫu Etsy đã lọc theo dịp.
- Giai đoạn: **Sắp tới → 🎨 Thiết kế → 🚀 Lên sản phẩm → 📈 Đẩy mạnh → ⏰ Quá hạn đặt hàng → 🔥 Cao điểm → Hết mùa**; giai đoạn hiện tại hiện bằng nhãn kèm lời khuyên. Hạn đặt hàng = ngày lễ − 10 ngày fulfillment − 3 ngày dự phòng.
- **Ý tưởng ghép ngách**: dịp × keyword Watchlist (ví dụ "halloween football mom"); bấm **Theo dõi** để đưa vào Watchlist.
- Chỉnh danh sách dịp và số ngày fulfillment trong `backend/config/us_calendar.yaml`.

### Cài đặt (`/settings`)

- **Watchlist keyword**: danh sách hiện tại, bấm để mở trang chi tiết, xóa keyword (thêm keyword ở trang Watchlist).
- **Nguồn dữ liệu**: bật/tắt từng nguồn (Etsy, Google gợi ý, Google xu hướng ngày, Pinterest xu hướng, Pinterest tra từ khoá, Etsy bứt phá, Etsy đếm cạnh tranh, Đối thủ Shopify), trạng thái lần quét gần nhất. Nút **Quét ngay**.
- **Lịch sử quét**: từng lần quét, nguồn, số bản ghi, lỗi (nếu có).

Chấm **trạng thái nguồn** ở góc phải thanh menu: **xanh** = mọi nguồn ổn, **cam** = có nguồn lỗi hoặc chưa cài. Bấm để xem từng nguồn quét lần cuối khi nào (trên điện thoại: cuối Menu).

---

## 3. Cấu hình và xử lý sự cố

| File | Chỉnh gì |
| --- | --- |
| `backend/.env` | Etsy API key, Telegram token/chat, địa chỉ app, thư mục sao lưu (không chia sẻ file này) |
| `backend/config/ip_terms.yaml` | Danh sách thương hiệu/tên riêng cho kiểm tra rủi ro |
| `backend/config/alerts.yaml` | Bật/tắt Telegram, ngưỡng tin, số tin mỗi thông báo, giờ yên lặng |
| `backend/config/listing_signals.yaml` | Truy vấn Etsy bứt phá, ngưỡng Super Breakout / Steady Grower, phạt spike (`momentum:`) |
| `backend/config/shopify.yaml` | Đối thủ Shopify: số trang đọc, tốc độ gọi, số mẫu mới để báo 🛍️ |
| `backend/config/topics.yaml` | Ngách mới nổi: số listing/shop tối thiểu, mức gộp, từ chung bị bỏ, tin 🧭 |
| `backend/config/us_calendar.yaml` | Dịp lễ, ngày fulfillment |
| `backend/config/pod_filter.yaml` | Từ loại khỏi Trend Radar |
| `backend/config/pinterest.yaml` | Pinterest: bật/tắt, danh sách đang tăng, số từ khoá tra mỗi lần quét, ngưỡng giai đoạn |

| Vấn đề | Cách xử lý |
| --- | --- |
| Không mở được trang | Trên VPS: `systemctl status caddy pod-radar-ui pod-radar-api`. Nếu IP của VPS đã đổi: xem `deploy/VPS.md` |
| Trang báo "Không tải được dữ liệu" | Backend tắt: `sudo systemctl restart pod-radar-api` trên VPS |
| Đã push mà app chưa đổi | Chờ ~5 phút (lâu hơn nếu đang quét); xem `backend/data/logs/deploy.log` trên VPS |
| Không thấy tin Telegram | Tin im lặng không hiện thông báo → mở chat với bot; kiểm tra bằng nút **Gửi tin thử** ở Tin mới |
| Lần quét lỗi | Xem `backend/data/logs/daily-scan.log` trên VPS |
| Cần khôi phục dữ liệu | Làm trên VPS theo mục "Quét và sao lưu" trong `README.md` |
