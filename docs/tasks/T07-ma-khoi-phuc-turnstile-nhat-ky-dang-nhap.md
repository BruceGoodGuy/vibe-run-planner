# T07 · Mã khôi phục, Turnstile, nhật ký đăng nhập

| | |
|---|---|
| Giai đoạn | M1 · Đăng nhập |
| Module | auth |
| Phụ thuộc | T06 |
| Nhãn | `security` |
| Màn hình mẫu | [`MRecovery`](../../design/screens/MRecovery.html), [`MSecurity`](../../design/screens/MSecurity.html) |
| Spec | SECURITY.md |

## Mục tiêu
Mất điện thoại vẫn vào lại được, và không ai dò được mã.

## Phạm vi
- 10 mã khôi phục, lưu hash PBKDF2 (WebCrypto), mỗi mã dùng 1 lần, hiện 1 lần lúc tạo
- Turnstile ở form mã khôi phục; rate limit 5 lần sai / 15 phút
- Gửi email báo khi dùng mã (adapter `Mailer`; dùng Cloudflare Email Routing hoặc nhà cung cấp Penn chọn, hỏi trước)
- Nhật ký đăng nhập: thời gian, thiết bị, kết quả; hiện trong `MSecurity`

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Mã đã dùng không dùng lại được
- [ ] Sai 5 lần thì bị khoá đúng 15 phút
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test hash và so sánh
- E2E luồng khôi phục với Turnstile ở chế độ test key

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T06 (2026-12-08)
- MLogin (`apps/app/src/web/features/auth/LoginScreen.tsx`) chưa có link "Dùng mã khôi phục" của màn mẫu; T07 thêm link và luồng.
- Đăng nhập bằng mã khôi phục nên tạo phiên bằng cùng đường với passkey (`sessions.create`, cookie `setSessionCookie` trong `modules/auth/cookie.ts`) và ghi nhật ký qua `authLookup`.
- `RATE_LIMIT_AUTH` đang dùng khoá chung `unknown` khi không có IP; `env.test` nới lên 1000/phút cho e2e, production giữ 10/phút.
- **security-reviewer T06 (Medium):** thêm passkey, xoá passkey, thu hồi phiên chỉ cần một phiên còn hạn (tới 30 ngày). Kẻ cướp phiên có thể cài passkey của mình. Nên đòi xác minh lại gần đây (ceremony `get` với purpose `reauth`, hoặc `authenticated_at` trên phiên, hạn khoảng 5 phút) trước khi thêm hay xoá passkey và tạo mã khôi phục; ghi `login_log` khi có passkey mới.
- security-reviewer T06 (Low): RP ID và origin đang lấy từ Host của request. Cân nhắc cố định bằng biến môi trường (Zod) và tắt `workers_dev` khi có tên miền riêng.
- Turnstile cần nới CSP (`script-src`/`frame-src` đã có `challenges.cloudflare.com`); có thể phải trả `style-src 'unsafe-inline'` (SECURITY §2).
