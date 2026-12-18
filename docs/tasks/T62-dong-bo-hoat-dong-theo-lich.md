# T62 · Đồng bộ buổi chạy theo lịch và lưu lỗi đồng bộ

| | |
|---|---|
| Giai đoạn | M4 · Đồng bộ |
| Module | sync, profile |
| Phụ thuộc | T29 |
| Nhãn | security |
| Màn hình mẫu | [`Connections`](../../design/screens/Connections.html) |
| Spec | spec §1.1 (Lịch sử tập: đồng bộ trong 48 giờ) |

## Mục tiêu
Tách từ T29 (2026-12-17). App tự kéo buổi chạy và chỉ số sức khoẻ theo lịch, lưu lỗi đồng bộ, và mục Kết nối của Cài đặt cho thử lại.

## Phạm vi
- Nối `createScheduledSync` vào cron của Worker (hiện cron chỉ gửi bài lên intervals.icu).
- Lưu lỗi đồng bộ gần nhất (cần migration: thêm cột lỗi vào `sync_state`, hỏi Penn trước).
- `POST /api/sync/pull` để thử lại, có giới hạn tần suất; nút "Đồng bộ lại" ở mục Kết nối.
- Đơn vị km hoặc mile trong Cài đặt (chuyển từ T08), lưu trong `profile_items`.

## Ngoài phạm vi
- Strava và nhật ký đồng bộ chi tiết của màn mẫu: chỉ làm khi Penn yêu cầu.
- Trạng thái AI provider: làm ở T23.

## Tiêu chí nghiệm thu
- [ ] Mục Kết nối hiện lần đồng bộ cuối thật và lỗi gần nhất
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Integration: cron kéo dữ liệu, lỗi được lưu rồi xoá khi đồng bộ thành công.
- E2E trên iPhone: thử lại đồng bộ.

## Ghi chú
_Agent điền khi làm._
