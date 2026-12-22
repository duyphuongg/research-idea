# POD Trend Radar

Ứng dụng nghiên cứu ngách & sản phẩm POD (t-shirt, sweatshirt, hoodie) bán chạy tại Mỹ.
Phase 1: connector Etsy, theo dõi Best Sellers (snapshot hằng ngày, tăng trưởng 7 ngày, 🔥), trang Cài đặt.
Phase 2: Trend Radar — gom tín hiệu từ Etsy + Google (thị trường Mỹ), chấm điểm cơ hội 0–100 cho từng keyword/ngách.

## Cài đặt

Yêu cầu: [uv](https://docs.astral.sh/uv/) (tự tải Python 3.12), Node 20+.

```bash
make install
cp backend/.env.example backend/.env       # điền ETSY_API_KEY
cp frontend/.env.local.example frontend/.env.local
make migrate
```

### Lấy Etsy API key
1. Đăng nhập https://www.etsy.com/developers/your-apps → **Create a new app**.
2. Copy key vào `ETSY_API_KEY` trong `backend/.env` theo đúng định dạng Etsy hướng dẫn ở trang app
   (nếu Etsy yêu cầu dạng `keystring:shared_secret` thì nhập cả hai).
3. Kiểm tra: `make smoke` → phải thấy `[ok] etsy: ... products`.

## Chạy

App chạy trên VPS từ 08/12/2026: https://207-211-166-68.sslip.io (user `radar`), mở được từ mọi máy và điện thoại. VPS tự quét lúc 8:00 và 20:00 (giờ Việt Nam) và tự cập nhật trong ~5 phút sau mỗi lần push lên `main`. Vận hành, xem log, đổi mật khẩu: `deploy/VPS.md`.

Vào **Cài đặt** → thêm keyword (vd `nurse`, `dog mom`) → **Quét ngay** → xem **Best Sellers**.
Velocity/🔥 cần ít nhất 2 lần quét cách nhau ≥ 3 ngày.

### Chạy trên máy cá nhân (khi phát triển)

```bash
make up     # bật backend + giao diện và mở http://localhost:3737
make down   # tắt
```

`make up` chạy bản build của giao diện (tự build lại khi code thay đổi). Giao diện tự chuyển `/api/*` sang backend; backend chỉ nghe trong máy (127.0.0.1:8020). Dữ liệu là `backend/data/radar.db` trên máy đó, không phải dữ liệu của VPS.

(Chạy riêng từng phần: `make dev-backend` — API ở http://localhost:8020, tài liệu API ở /docs; `make dev-frontend`.)

**Không quét từ máy cá nhân khi VPS đang chạy**: hai máy dùng chung Etsy key sẽ cùng hết quota. Vì vậy không dùng `make scan-now`, `make install-daily`, `make up CATCHUP_HOURS=…` hay nút **Quét ngay** trên bản local, và để `SCHEDULER_ENABLED=false` trong `backend/.env`. Máy nào còn lịch quét cũ thì gỡ bằng `make uninstall-daily`.

### Quét và sao lưu

Một lần quét ~8–10 phút. Số liệu lưu theo ngày (UTC): lần quét tối cập nhật lại số của ngày đó cho mới hơn, nên mức tăng/ngày vẫn so giữa các ngày. Log trên VPS: `backend/data/logs/daily-scan.log`.

Sau mỗi lần quét, database được sao lưu vào `backend/data/backups/` trên VPS (1 bản/ngày, nén `.db.gz`, mặc định giữ 3 bản; đổi bằng `BACKUP_KEEP` trong `backend/.env`). Khôi phục trên VPS, khi không có lần quét nào đang chạy:

```bash
cd /home/ubuntu/pod-radar/backend/data
sudo systemctl stop pod-radar-api
rm -f radar.db-wal radar.db-shm
gunzip -c backups/radar-NGÀY.db.gz > radar.db
sudo systemctl start pod-radar-api
```

## Extension cho Etsy

Xem `extension/README.md`: thanh số liệu trên từng listing Etsy, bảng bên phải, highlight, nút Theo dõi.

## Trend Radar (Phase 2)

Nguồn dữ liệu (chỉ thị trường Mỹ):
- **Etsy** — chỉ shop ở Mỹ, giá USD: lượt xem TB/ngày, số listing mới ≤ 30 ngày, tổng listing (cạnh tranh), tag phổ biến → ngách con.
- **Google gợi ý (US)** — cụm từ người Mỹ gõ sau "<keyword> shirt/hoodie/sweatshirt" → ngách con.
- **Google xu hướng ngày (US)** — sự kiện/tìm kiếm nóng trong ngày (đã lọc theo POD).

Điểm 0–100 = nhu cầu 35% + đà tăng 45% + ít cạnh tranh 20% (chỉnh trong `backend/config/scoring.yaml`).
- Nhu cầu: percentile theo từng nguồn, kéo về 0.5 khi nguồn có < 5 keyword.
- Đà tăng: tăng > 5% → 0.5–1 theo thứ hạng; đi ngang (±5%) → 0.25; giảm → 0; chưa đủ lịch sử → 0.5.
- Cạnh tranh: tương đối giữa các seed, kéo về 0.5 khi < 5 seed.
- Thiếu đà tăng/cạnh tranh được tính trung tính 0.5 (không bị loại), giao diện vẫn hiện "—".

Bộ lọc POD chỉnh trong `backend/config/pod_filter.yaml`. Đà tăng cần ≥ 8 ngày dữ liệu (quét hằng ngày).
Sửa `pod_filter.yaml` / `scoring.yaml` rồi chạy `make rescore` để áp dụng lại bộ lọc và điểm cho dữ liệu hiện có; backend đang chạy tự đọc cấu hình mới ở lần quét tới.

Bấm **+ Theo dõi** ở một ngách khám phá để Etsy quét sản phẩm cho ngách đó từ lần sau.
TikTok Creative Center và Google Trends (biểu đồ quan tâm) chưa hỗ trợ: cả hai chặn truy cập tự động.

## Etsy Listing Signals

Trang **Listing Signals** theo dõi listing áo mới (≤ 30 ngày tuổi) của shop Mỹ trên Etsy (giá USD), cập nhật hằng ngày cho tới khi listing 45 ngày tuổi.
Mỗi listing được xếp vào một nhóm: **Super Breakout**, **Steady Grower**, **Graduated**, **Calibrating** (chưa đủ dữ liệu) hoặc **Đã gỡ** (listing không còn trên Etsy hoặc không còn là áo của shop US, giá USD).
DSR = lượt lưu mới / lượt xem mới giữa hai lần quét.
Ngưỡng phân nhóm và các truy vấn tìm listing chỉnh trong `backend/config/listing_signals.yaml`.
Cần ít nhất 2 lần quét (2 ngày) mới có tín hiệu; lần đầu mọi listing đều là Calibrating.
Tốn khoảng vài trăm request Etsy mỗi ngày, trên quota 5.000/ngày.
Tag của các listing bứt phá được đưa vào Trend Radar với nguồn "Etsy bứt phá".
Chạy riêng: `POST /api/scans` với `{"sources": ["etsy_signals"]}`.


Listing bán **file thiết kế** (PNG/SVG, mockup, digital download, sublimation design, DTF/iron-on transfer — hoặc Etsy ghi `listing_type: download`) bị bỏ qua, không tính là áo; listing đã theo dõi mà là file số sẽ chuyển sang "Đã gỡ" ở lần quét kế tiếp.

## Lịch mùa vụ (Mỹ)

Trang **Lịch mùa vụ**: các dịp bán áo POD ở Mỹ (lễ lớn, Back to School, Nurses Week, tháng nhận thức, sale TikTok Shop 11.11 / 12.12 / Black Friday / Cyber Monday) với số ngày còn lại, giai đoạn hiện tại và việc nên làm.
Ngoài ra còn có Women's History Month, Earth Day, Cinco de Mayo, Mardi Gras, Juneteenth, Grandparents Day, Hispanic Heritage Month và Día de los Muertos.
Mốc tính lùi: thiết kế −8 tuần, lên sản phẩm −6 tuần, đẩy mạnh −4 tuần, hạn chót giao hàng −10 ngày (in + giao POD).
Mỗi sự kiện gợi ý ghép với seed của bạn (vd "halloween nurse"); các sự kiện sale ghép dạng "<seed> gift" / "<seed> christmas gift". Đồng thời liệt kê keyword liên quan đang có trên Trend Radar.
Chỉnh sự kiện / thời gian giao hàng trong `backend/config/us_calendar.yaml`.

## Shop Explorer (`/shops`)

Shop Etsy ở Mỹ mà app thấy qua các lần quét (shop của mọi listing Etsy và Etsy bứt phá). Mỗi lần quét, app chụp **tổng số đơn đã bán** của shop (Etsy công khai số này), số listing, rating, lượt yêu thích — 1 bản/ngày. Từ đó:

- **+Đơn 7 ngày / 30 ngày** = tổng đơn hôm nay − tổng đơn 7/30 ngày trước. Chưa đủ lịch sử thì hiện số tính được kèm "(n ngày)"; chưa có 2 lần chụp thì hiện "—" (không phải 0).
- **Đơn/listing** = tổng đơn ÷ số listing đang bán (shop ít listing mà bán nhiều = mẫu mạnh).
- Tìm theo ngách (vd `game day` — shop có sản phẩm khớp nguyên từ), lọc theo tổng đơn, số listing, đơn/listing, năm mở shop, rating; lọc nhanh "Đang lên 7 ngày", "Shop mới 2025–2026", "Ít listing bán nhiều", "Shop lớn".
- Bấm ☆ để **theo dõi shop**: shop hiện ở trang Watchlist ("Shop đang theo dõi") và được cập nhật trực tiếp mỗi lần quét (1 request Etsy/shop).
- Tin 🏪 **Shop tăng tốc** (Tin mới + Telegram, im lặng): shop đang theo dõi bán ≥ 30 đơn/7 ngày và ≥ 1,5× tuần trước (`shop_min_sales_7d`, `shop_growth` trong `backend/config/alerts.yaml`).
- Tin tổng kết thứ Hai có mục 🏪 top 3 shop ra nhiều đơn nhất 7 ngày trong các ngách của Watchlist.

## Watchlist & Tin mới

**Watchlist** (`/watchlist`): các keyword bạn theo dõi. Mỗi keyword là một thẻ: điểm, ngách con tìm được (từ tag Etsy và gợi ý Google), số mẫu Etsy đang Super Breakout / Steady Grower kèm ảnh, nút xem chi tiết và xem listing (trang Etsy bứt phá lọc sẵn theo keyword). Etsy, Google gợi ý và Etsy bứt phá dùng Watchlist để tìm; Google xu hướng ngày thì không.

**Tin mới** (`/alerts`): sau mỗi lần quét, app tìm và lưu tin:

| Tin | Khi nào | Phạm vi |
|---|---|---|
| 🚀 Ngách bứt phá | điểm ≥ 60 và tăng trưởng > 20% | keyword trong Watchlist + ngách con |
| 🔥 Etsy bứt phá | listing vừa thành Super Breakout (mọi ngách) hoặc Steady Grower (ngách trong Watchlist) | |
| ⭐ Sản phẩm hot | sản phẩm vừa có nhãn 🔥 ở trang Bán chạy | keyword trong Watchlist |

Mỗi ngách/sản phẩm chỉ báo 1 lần trong 7 ngày, trừ khi lên mức cao hơn (Steady Grower → Super Breakout). Ngưỡng chỉnh trong `backend/config/alerts.yaml`. Tin ngách bứt phá cần vài ngày dữ liệu để có tăng trưởng.

### Thông báo Telegram

1. Trong Telegram, chat với **@BotFather** → `/newbot` → đặt tên → nhận **token**.
2. Mở chat với bot vừa tạo, gửi 1 tin bất kỳ (vd "hi").
3. Trên VPS: `cd /home/ubuntu/pod-radar/backend && .venv/bin/python scripts/telegram_setup.py` → dán token (không hiện khi gõ). Lệnh tự tìm chat của bạn, hỏi địa chỉ app (nhập https://207-211-166-68.sslip.io), lưu vào `backend/.env` và gửi tin thử.
4. Khởi động lại backend: `sudo systemctl restart pod-radar-api`.

Sau mỗi lần quét (8:00 và 20:00), bot gửi **1 thông báo duy nhất** cho cả lần quét: một album ảnh, chú thích liệt kê tối đa 5 tin quan trọng nhất (lý do, link mở trong app), còn lại gom thành dòng "… và N tin khác".

- **Im lặng** (không rung/chuông) trừ khi có tin 🚀 ngách bứt phá hoặc 🔥 Super Breakout.
- **Giờ yên lặng** 22:00–7:00 (giờ máy): không gửi gì, tin được giữ lại và gửi ở lần quét kế tiếp. Chỉnh `quiet_start` / `quiet_end` trong `backend/config/alerts.yaml` (đặt bằng nhau để tắt).
- **Tổng kết tuần**: lần quét đầu tiên mỗi tuần (thường sáng thứ Hai 8:00) gửi thêm 1 tin "Tổng kết 7 ngày qua" (thứ Hai tới Chủ nhật trước đó; lần chạy đầu sau khi cài chỉ ghi nhận tuần hiện tại, tin đầu tiên gửi vào thứ Hai tuần sau): ngách tăng mạnh nhất 7 ngày, Watchlist (điểm · số listing bứt phá · số tin), sự kiện sắp tới theo lịch mùa vụ, và số tin tuần qua. Xem trước và gửi ngay bằng `make digest-now` (không ảnh hưởng lịch gửi thứ Hai).

Trang Tin mới có nút **Gửi tin thử**. Token chỉ nằm trong `backend/.env`, không hiện ra giao diện hay log. Telegram lỗi không làm hỏng lần quét; tin chưa gửi được sẽ gửi lại ở lần quét sau (trong 2 ngày), tin tổng kết gửi lỗi sẽ thử lại ở lần quét kế tiếp.

## Test

```bash
make test           # backend unit/API tests, không gọi mạng
make smoke          # gọi thật các nguồn đã cấu hình
```

## Lưu ý vận hành
- Luôn chạy backend bằng `make dev-backend` (file `.env` và đường dẫn SQLite được tính tương đối theo thư mục `backend/`).
- Mở dashboard tại http://localhost:3737 (CORS mặc định chỉ cho phép origin này; nếu khác thì đổi `CORS_ORIGINS`).
- API không có xác thực, vì vậy không chạy với `--host 0.0.0.0` trên mạng dùng chung.

## Lưu ý
- Reviews/favorites là chỉ số proxy, không phải doanh số thật.
- Chỉ dùng cho nghiên cứu nội bộ, tần suất thấp, tuân thủ điều khoản API của từng nền tảng.
