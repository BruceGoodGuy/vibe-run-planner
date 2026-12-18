# T64 · Chỉ số bổ sung: VO2 max, heatmap độ khó, lộ trình

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | analysis, db, web |
| Phụ thuộc | T27 |
| Nhãn | `science` |
| Màn hình mẫu | [`MInsights`](../../design/screens/MInsights.html), [`MReview`](../../design/screens/MReview.html), [`Review`](../../design/screens/Review.html) |
| Spec | spec §6, §11 (cần bổ sung) |

## Mục tiêu
Làm nốt phần của T27 chưa có căn cứ trong spec hoặc chưa có dữ liệu. T27 chỉ làm phần đã có công thức.

## Phạm vi
- VO2 max chạy bộ của Garmin: cần thêm cột vào `health_daily` (migration, phải hỏi Penn) và xác nhận intervals.icu có trả trường này.
- Heatmap độ khó theo ngày (MReview): spec chưa định nghĩa "độ khó" một buổi (session-RPE? tải theo vùng tim?).
- Đường "lộ trình" so tiến độ với plan: spec chưa định nghĩa mốc tiến độ mong đợi theo tuần.
- Nhập tay điểm Training Readiness để so với số của app (MInsights): cần chỗ lưu (migration) và quy tắc so.
- Mức nền HRV theo smallest worthwhile change (spec §5) để vẽ dải nền: spec ghi "tính từ ít nhất 14 đêm" nhưng chưa nêu công thức (ví dụ TB 7 ngày ± 0,5 × SD 60 ngày, Plews 2012).

## Ngoài phạm vi
- Phần T27 đã làm: TB 7/28 ngày của nhịp tim nghỉ, HRV, giấc ngủ; tải 7/28 theo km; dự đoán thành tích; đánh giá plan theo loại bài.

## Tiêu chí nghiệm thu
- [x] Penn chốt công thức cho từng mục và cập nhật `docs/plan-engine-spec.md` trước khi code (Penn uỷ quyền cho AI, 2026-12-18)
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test domain cho mỗi công thức mới; E2E 2 profile

## Ghi chú
_Tạo 2026-12-17 khi làm T27 (AI tách phần chưa có căn cứ)._

- 2026-12-18 Penn: "Duyệt hết. Công thức thì dựa vào khoa học đưa giúp tôi." Plan và migration được duyệt; công thức do AI đề xuất, ghi ở spec §6 ("Chỉ số bổ sung").
- Đã làm: cột `health_daily.vo2max` (migration 0007) lấy từ trường `vo2max` của wellness intervals.icu; thẻ VO2 max 6 tuần; heatmap độ khó 5 tuần theo session-RPE; dải HRV bình thường ở thẻ Sức khoẻ (dùng chung `hrvBand` với T65).
- Quyết định (AI): chưa làm đường lộ trình (plan không có thời gian mục tiêu) và nhập tay Training Readiness (công thức đóng của Garmin). Nếu Penn muốn, cần task riêng thêm thời gian mục tiêu cho plan.
- Chưa kiểm được ở máy rằng intervals.icu trả `vo2max` với tài khoản của Penn (mạng chặn intervals.icu); trường thiếu thì app hiện "Chưa có số đo".
