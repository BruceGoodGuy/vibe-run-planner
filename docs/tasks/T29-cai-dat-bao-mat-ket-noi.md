# T29 · Cài đặt, bảo mật, kết nối

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | auth, sync, web |
| Phụ thuộc | T07, T09, T18 |
| Nhãn | `security` |
| Màn hình mẫu | [`MSecurity`](../../design/screens/MSecurity.html), [`Connections`](../../design/screens/Connections.html) |
| Spec | SECURITY.md |

## Mục tiêu
Quản lý passkey, phiên, mã khôi phục, kết nối và trạng thái đồng bộ.

## Phạm vi
- Danh sách passkey, phiên (đăng xuất từ xa), nhật ký đăng nhập
- Kết nối Garmin, intervals.icu, AI provider: trạng thái, lần sync cuối, lỗi, thử lại

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Không có giá trị token nào hiện ra client
- [x] `pnpm check` xanh; e2e Cài đặt xanh ở máy (Chromium), toàn bộ e2e chờ CI
- [x] Qua `security-reviewer` (PASS)

## Test bắt buộc
- E2E; test bảo mật không lộ token

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T08 (2026-12-08, Penn duyệt)
- Thêm lựa chọn đơn vị hiển thị km/mile (lưu trong `profile_items`). DB luôn lưu mét và giây; chỉ đổi lúc hiển thị (pace `/km` hoặc `/mi`).

### Penn duyệt lượt 1 ngày 2026-12-17

Penn cho phép làm xuyên đêm và tự duyệt plan. Agent chọn phạm vi không cần migration hay secret mới.

Đổi phạm vi (Penn cho phép tự duyệt ngày 2026-12-17): phần passkey, mã khôi phục, phiên (đăng xuất từ xa) và nhật ký đăng nhập đã có từ T07. T29 chỉ thêm mục "Kết nối". Phần đồng bộ buổi chạy theo lịch, lưu lỗi đồng bộ, thử lại đồng bộ và đơn vị km/mile chuyển sang T62. Trạng thái AI provider làm ở T23.

### Kết quả

- Mục "Kết nối" trong Cài đặt (`features/connections`):
  - intervals.icu gửi bài: đã kết nối hay chưa, số bài đã gửi và chờ gửi, lần gửi cuối, số bài lỗi kèm lý do, nút "Gửi lại bài lỗi" (dùng API của T18).
  - intervals.icu buổi chạy và sức khoẻ: lần đồng bộ cuối (`/api/sync/status`).
  - AI: "Chưa dùng".
- Test canary: đặt key giả vào môi trường, gọi mọi API của Cài đặt và Kết nối, khẳng định phản hồi không chứa key hay mã phiên.
