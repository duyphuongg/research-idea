/** Plain-Vietnamese explanations for the terms the app shows; one entry per term, used by <Hint>. */
export const GLOSSARY = {
  luu: "Lượt lưu (favorite) trên Etsy: người xem bấm tim để lưu mẫu lại. Tăng nhanh nghĩa là nhiều người thích mẫu này.",
  tang_deu:
    "Lượt lưu trung bình mỗi ngày trong 7 ngày qua, đã trừ phần tăng dồn vào 1 ngày — để một ngày may mắn không làm mẫu trông như đang bùng.",
  ti_le_luu:
    "Trong 100 người xem mẫu, bao nhiêu người bấm lưu (tính trên 7 ngày). Cao nghĩa là mẫu hấp dẫn người xem.",
  bung_no: "Mẫu đăng chưa quá 14 ngày, mỗi ngày được ≥ 5 lượt lưu đều đặn và tỉ lệ lưu ≥ 5% (khi Etsy chưa cập nhật lượt xem thì chỉ xét lượt lưu).",
  tang_deu_status: "Mẫu được ≥ 2 lượt lưu mỗi ngày đều đặn, tỉ lệ lưu ≥ 3% (nếu đã đo được); từ 5 lượt lưu mỗi ngày thì không xét tỉ lệ lưu.",
  ket_hop:
    "Mẫu bán tốt (Mới bứt phá, Tăng đều, Bán ổn định) có tag về dịp này hay đi kèm ý tưởng gì: số = số mẫu. Từ chỉ là tên khác của dịp (holiday, merry…) đã được bỏ.",
  an_thuong_hieu:
    "Ẩn mẫu có tên thương hiệu / nhân vật / giải đấu 🔴 trong tiêu đề. Không ẩn mẫu chỉ ghi tên phôi áo (Comfort Colors, Gildan, Bella Canvas): bỏ chữ đó khỏi tiêu đề là dùng được design. Mặc định tắt: mẫu vẫn hiện kèm nhãn.",
  da_chin: "Mẫu đã hơn 30 ngày tuổi, có ≥ 30 lượt lưu và vẫn được ≥ 1 lượt lưu mỗi ngày: bán đều, đã được thị trường chứng minh, nhưng không còn tăng nhanh. Không nằm trong tab Đang lên.",
  dang_do: "Mẫu mới phát hiện, cần thêm vài lần quét để biết có đang lên hay không.",
  spike: "Hơn 60% lượt lưu gần đây đến trong 1 ngày — có thể chỉ là đột biến, nên theo dõi thêm.",
  diem: "Điểm 0–100 cho thị trường Mỹ: nhu cầu (35%) + đà tăng so với tuần trước (45%) + ít cạnh tranh (20%).",
  co_hoi: "Độ nóng (nhu cầu + đà tăng) nhân với mức ít đối thủ: ngách đang lên mà ít người bán sẽ có cơ hội cao.",
  canh_tranh: "Số listing trên Etsy khi tìm \"<từ khoá> shirt\". Dưới 10.000 là thấp, dưới 50.000 là vừa.",
  toc_do: "So với listing trung bình: 1× là bằng trung bình, 3× là gấp 3 lần. Ngách ít mẫu bị kéo về trung bình nên số cao là đáng tin.",
  nhip: "Số đơn 7 ngày qua so với 7 ngày trước đó. Chỉ tính khi tuần trước shop có từ 10 đơn.",
  doanh_thu: "Ước tính: số đơn 7 ngày × giá trung vị các mẫu của shop. Không phải doanh thu thật.",
  tung_mau: "Số listing shop thêm trong 7 ngày. Shop vừa tung nhiều mẫu vừa tăng đơn là đang thử design bán được.",
  tu_khoa_kham_pha:
    "Từ khoá app tự tìm ra (từ tag Etsy, gợi ý Google) chứ không phải từ khoá bạn tự thêm vào Watchlist.",
  chi_pod: "Ẩn cụm từ không phải nhu cầu mua áo (tên người, tin tức, sản phẩm khác…).",
  gop_y: "Gộp các từ khoá cùng một ý (christmas shirt, christmas sweatshirt… → christmas) và ẩn từ khoá chỉ gồm từ chung như loại áo, “gift”, “comfort color”. Danh sách từ chung nằm trong config/topics.yaml.",
  ban_chay_hot: "Top 10% sản phẩm tăng nhanh nhất trong cùng loại áo.",
  giai_doan_pinterest:
    "Theo % tăng trên Pinterest: Mới nổi = tăng ≥ 1.000% so với năm trước (năm ngoái gần như chưa ai tìm); Đang tăng = tăng ≥ 20% so với tháng trước và tuần này không giảm; Đỉnh = tháng tăng nhưng tuần này giảm; Giảm = tháng này giảm; Ổn định = còn lại.",
  pinterest_nguon:
    "% tăng tìm kiếm trên Pinterest Mỹ (Pinterest Trends, số theo tuần) của từ khoá trong Watchlist và từ khoá áo điểm cao nhất, tra lại mỗi 3 ngày, cùng từ khoá áo trong danh sách đang tăng của Pinterest. Pinterest chỉ có số cho từ khoá đủ nhiều người tìm. Người dùng Pinterest tìm ý tưởng quà và trang trí trước khi mua vài tuần.",
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
