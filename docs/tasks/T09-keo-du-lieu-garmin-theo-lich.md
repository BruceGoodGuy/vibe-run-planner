# T09 · Kéo dữ liệu Garmin theo lịch

| | |
|---|---|
| Giai đoạn | M2 · Dữ liệu |
| Module | sync, adapters/garmin |
| Phụ thuộc | T08, T05 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | spec §1.1 |

## Mục tiêu
Hoạt động, file FIT và chỉ số sức khoẻ hằng ngày tự về app mỗi 30 phút.

## Phạm vi
- Adapter `garmin` (Personal API) cài đặt `ActivitySource`, `HealthSource`; token mã hoá AES-GCM trong KV
- Cron mỗi 30 phút: kéo activity mới, tải FIT lên R2, kéo health (ngủ, HRV, nhịp tim nghỉ)
- Idempotent theo activity ID; ghi thời điểm đồng bộ cuối cho từng nguồn
- **Trước khi code:** xác nhận các trường Personal API thực sự trả về (việc còn mở) và báo Penn

Đổi phạm vi (Penn duyệt ngày 2026-12-10): nguồn là intervals.icu thay cho Garmin Personal API. Adapter `intervals` (API key cá nhân, mã hoá AES-GCM) cài đặt `ActivitySource`, `HealthSource` cho activity, file FIT gốc và wellness (ngủ, HRV, nhịp tim nghỉ). Việc xác nhận trường thật áp dụng cho intervals.icu (xem Ghi chú).

## Ngoài phạm vi
- Phân tích (M5)

## Tiêu chí nghiệm thu
- [ ] Chạy cron 2 lần liên tiếp không tạo bản ghi trùng
- [ ] Lỗi mạng hoặc 401 được ghi log và hiện trạng thái trong màn Kết nối
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test adapter với response mẫu
- Integration test scheduled handler với fake adapter

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt lượt 1 ngày 2026-12-10

- Penn: "Tôi đồng ý hết các đề xuất". Nguồn đổi sang intervals.icu (xem dòng "Đổi phạm vi" ở mục Phạm vi). Lý do: Garmin chỉ cấp API cho doanh nghiệp được duyệt; thư viện không chính thức phải lưu mật khẩu Garmin và trái điều khoản.
- Plan `docs/tasks/T09/plan.md` (Codex lập 2026-12-09) viết cho Garmin. Giữ nguyên phần sync, cron, R2, idempotent, checkpoint và test; phần adapter lập lại cho intervals.icu.
- Lượt 2 (bắt buộc trước khi viết adapter): bảng khái niệm → trường thật → đơn vị → múi giờ → cách xử lý khi thiếu, cho activity, file FIT gốc và wellness (ngủ, HRV, nhịp tim nghỉ). Lấy từ tài liệu API chính thức của intervals.icu hoặc payload Penn đã che. Trình Penn duyệt.
- Q1: mức A, chỉ map trường bắt buộc đã xác minh.
- Q2: API trạng thái có auth và `no-store`. Mục trạng thái trong Settings chỉ làm khi Penn duyệt phần UI; màn đầy đủ để T29.
- Q3: lịch sử hoạt động 12 tuần theo spec §1.1. HRmax 12 tháng lấy từ intervals.icu nếu có, không có thì ghi là nguồn còn thiếu.
- Luật 3: Penn cho phép sửa cột nguồn ở spec §1.1 thành "Garmin qua intervals.icu". API key intervals.icu và khoá AES-GCM do Penn tự đặt bằng secret. Cron, KV, R2 và migration trình riêng trước khi thêm.
- T18 (đẩy bài lên intervals.icu) dùng lại adapter và API key này.
