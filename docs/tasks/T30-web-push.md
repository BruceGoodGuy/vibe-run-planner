# T30 · Web Push

| | |
|---|---|
| Giai đoạn | M7 · Hoàn thiện |
| Module | notifications |
| Phụ thuộc | T03, T25 |
| Nhãn | `pwa`, `security` |
| Màn hình mẫu | [`MToday`](../../design/screens/MToday.html) |
| Spec | PWA.md |

## Mục tiêu
Nhắc bài buổi sáng và nhắc check-in khi buổi chạy vừa sync.

## Phạm vi
- VAPID; đăng ký subscription sau khi người dùng bấm nút
- Cron gửi nhắc bài 6:00 (giờ VN); gửi nhắc check-in sau sync
- App badge số đề xuất
- Hướng dẫn riêng cho iPhone: phải thêm vào màn hình chính trước

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Từ chối quyền thì app vẫn chạy bình thường
- [x] `pnpm check` xanh, e2e liên quan xanh ở máy (toàn bộ e2e chạy trên CI)
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test payload; e2e mock Push API

## Ghi chú
- 2026-12-18: Penn duyệt bắt đầu T30 ("Ok"), gồm đọc secret VAPID và viết mã ký bằng Web Crypto, không cài thư viện. Không cần migration: bảng `push_subscriptions` đã có từ T08.
- Plan:
  1. Push **không kèm nội dung** (body rỗng): không cần mã hoá aes128gcm, không có dữ liệu sức khoẻ đi qua Apple/Google. Khi nhận push, service worker gọi `GET /api/push/message` (cookie phiên) để lấy tiêu đề, nội dung, đường dẫn và số badge; lỗi mạng thì hiện thông báo chung.
  2. Chữ ký VAPID (JWT ES256) bằng Web Crypto. `VAPID_PUBLIC_KEY` và `VAPID_PRIVATE_KEY` tuỳ chọn: thiếu hoặc sai thì tắt push, app vẫn chạy.
  3. Chống SSRF: chỉ nhận endpoint HTTPS của dịch vụ push đã biết (Apple, Google FCM, Mozilla, Microsoft).
  4. API: `GET /api/push/config`, `PUT` và `DELETE /api/push/subscription`, `GET /api/push/message`. Endpoint trả 404 hoặc 410 thì xoá đăng ký.
  5. Cron: lượt 23:00 UTC (6:00 giờ VN) gửi nhắc bài nếu hôm nay có bài; sau lượt kéo dữ liệu, có buổi chạy mới chưa check-in thì gửi nhắc check-in.
  6. Badge: số đề xuất chờ duyệt, đặt khi nhận push và khi app tải hộp đề xuất.
  7. Giao diện: mục "Thông báo" ở Hồ sơ, bật hoặc tắt bằng nút. Trên iPhone chưa thêm vào màn hình chính thì hiện hướng dẫn. Từ chối quyền thì báo, app chạy bình thường.
- Penn cần làm để bật thật: chạy `node scripts/generate-vapid-keys.mjs` ở máy, đặt hai secret `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` cho Worker (lệnh trong đầu script), rồi bật ở Cài đặt › Thông báo trong app đã thêm vào màn hình chính.
- Chưa kiểm trên iPhone thật: e2e giả lập Push API vì trình duyệt test không có dịch vụ push.
- security-reviewer: PASS. Đã sửa Low: giải mã khoá công khai nằm trong `try`. Giữ nguyên hai Low còn lại: 409 khi endpoint thuộc tài khoản khác (endpoint là URL bí mật, app một người dùng); tên bài và km hiện trên màn hình khoá (dữ liệu tập luyện, không phải sức khoẻ).
