# T27 · Chỉ số và Đánh giá plan

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | analysis, web |
| Phụ thuộc | T20 |
| Nhãn | `science` |
| Màn hình mẫu | [`MInsights`](../../design/screens/MInsights.html), [`MReview`](../../design/screens/MReview.html), [`Review`](../../design/screens/Review.html) |
| Spec | spec §6, §11 |

## Mục tiêu
Xu hướng thể lực và tiến độ so với lộ trình.

## Phạm vi
- VO2 max, giấc ngủ, HRV, nhịp tim nghỉ, dự đoán thành tích (công thức)
- Tỉ lệ tải 7/28 chỉ ghi "để theo dõi"
- Đánh giá plan: lộ trình, heatmap độ khó, đạt mục tiêu theo loại bài

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Không có chữ "vùng an toàn" cho ACWR
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- E2E 2 profile

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

- 2026-12-17 · Plan do AI lập, Penn cho tự duyệt mọi plan khi làm qua đêm. Chỉ làm phần có công thức; phần còn lại tách sang T64.
- Đổi phạm vi (AI, cùng ngày): bỏ VO2 max (D1 chưa có cột, cần migration), heatmap độ khó và đường lộ trình (spec chưa định nghĩa). Xem T64.
- Quy tắc app (AI đề xuất, chờ Penn xem lại):
  - TB 7 ngày cần ≥ 4 ngày có số đo; TB 28 ngày cần ≥ 14 ngày (cùng ngưỡng 14 đêm của mức nền HRV, spec §1.2). Thiếu thì ghi "Chưa đủ dữ liệu".
  - Tải 7/28 tính bằng km chạy (spec §6 không nêu đơn vị tải): km 7 ngày chia km TB mỗi tuần của 28 ngày. Ghi "Chỉ để theo dõi xu hướng tải", không có ngưỡng.
  - Dự đoán thành tích dùng đúng §3.1 (Riegel tới HM, Model 1 cho marathon, km tuần TB 4 tuần như engine), từ mốc hợp lệ của hồ sơ. Không hiệu chỉnh nhiệt.
  - Đánh giá plan: đếm theo loại bài các bài đã tới ngày, số bài ghép được (T21), mỗi bài xếp theo tiêu chí kém nhất (Không đạt > Gắn cờ > Đạt; còn thiếu dữ liệu thì không vào cột nào). Không có điểm tổng (§11.3).
- Dự đoán thành tích: PAR-Q+ dương thì ẩn (spec §1.1, không đặt mục tiêu thành tích); mốc có cờ HOT thì hiện câu nhắc test lại khi trời mát (§3.3). Cạnh phần marathon ghi các quy tắc app của §3.1 (mốc 5K/10K/HM, km TB 4 tuần, đường bình thường), gắn nhãn "Quy tắc app".
- Rà soát: `security-reviewer` PASS (2 Low: `inspect` có thể throw thì đi tới `onError`, giữ nguyên; `benchmark.timeS` kiểu số thực là đúng với dữ liệu mốc). `science-checker` lần 1 FAIL vì thiếu ghi quy tắc §3.1, cờ HOT, PAR-Q+, nhãn nguồn của thẻ Tải; đã sửa cả bốn và neo thêm số marathon tính tay trong test.
- Câu hỏi cho Penn (gợi ý sửa spec, chưa làm vì sửa spec phải hỏi): §6 nêu đơn vị tải; thêm mục xu hướng sức khoẻ (TB 7/28 ngày, số ngày đo tối thiểu); §11.3 nêu cách xếp bài thiếu dữ liệu; §3.1 ghi "hai quy tắc app" nhưng liệt kê bốn ý.
- `RUN_SPORTS` chuyển vào contracts để repo hồ sơ và màn Chỉ số dùng chung một danh sách môn chạy.

