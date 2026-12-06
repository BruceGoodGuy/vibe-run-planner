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
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
