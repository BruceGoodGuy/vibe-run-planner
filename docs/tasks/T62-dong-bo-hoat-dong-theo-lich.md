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

- 2026-12-18 · Penn duyệt hết các task còn lại, gồm migration cho T62. Plan do AI lập.
- Đã làm:
  - Migration `0006_t62_sync_errors.sql`: bảng mới `sync_errors` (user, nguồn, mã lỗi, giờ lỗi) thay vì thêm cột vào `sync_state`, vì `sync_state.last_synced_at` bắt buộc mà lỗi có thể xảy ra trước lần đồng bộ thành công đầu tiên. Chỉ lưu mã lỗi đã phân loại, không lưu nội dung từ nguồn.
  - Adapter `intervalsSyncSource` (packages/adapters) đọc activity và wellness của chủ API key; đọc chồng 2 ngày, lần đầu lấy 28 ngày sức khoẻ; không theo chuyển hướng; Zod kiểm phản hồi.
  - Cron 30 phút: gửi bài (T18) rồi kéo dữ liệu. Lượt hỏng lưu mã lỗi; lượt thành công xoá lỗi.
  - `POST /api/sync/pull` (cần phiên, giới hạn 10/phút theo IP, khoá riêng); `GET /api/sync/status` có thêm `lastError`.
  - Mục Kết nối: hiện lỗi gần nhất (đã dịch), lần thành công cuối, nút "Đồng bộ lại".
- Quyết định của AI, chưa làm:
  - Chưa lưu FIT gốc: app chưa có kho file (R2). Tạo bucket là việc của Penn; khi có thì đổi `hasOriginalFit` và `noBlobStore`.
  - Wellness của intervals.icu không ghi rõ thiết bị nguồn; app nhận như số đo từ Garmin.
  - Đơn vị km/mile trong Cài đặt: tách sang task mới vì phải đổi cách hiện số trên mọi màn.

- security-reviewer: ĐẠT, 4 Low. Đã sửa 3: cắt độ dài tên/môn từ nguồn, giới hạn số phần tử phản hồi, bỏ từng dòng wellness lệch thay vì hỏng cả lượt. Chưa sửa: rate limit `/api/sync/pull` theo IP thay vì theo user (app một người dùng, route cần phiên).
