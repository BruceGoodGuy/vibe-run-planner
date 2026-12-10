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

Đổi phạm vi (Penn duyệt ngày 2026-12-10, chuẩn bị đa thiết bị cho bản public): màn Kết nối hiện từng nguồn (intervals.icu, AI) với trạng thái riêng: chưa kết nối, đang hoạt động, lỗi, cần kết nối lại. Nguồn nào chưa bật thì các màn khác vẫn dùng được. Nếu T38 (OAuth intervals.icu) xong trước thì nút kết nối dùng OAuth, không thì nhập API key.

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Không có giá trị token nào hiện ra client
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E; test bảo mật không lộ token

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T08 (2026-12-08, Penn duyệt)
- Thêm lựa chọn đơn vị hiển thị km/mile (lưu trong `profile_items`). DB luôn lưu mét và giây; chỉ đổi lúc hiển thị (pace `/km` hoặc `/mi`).
