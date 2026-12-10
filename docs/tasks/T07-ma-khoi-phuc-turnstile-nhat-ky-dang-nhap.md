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

Đổi phạm vi (Penn duyệt ngày 2026-12-10): nhà cung cấp email là Resend, gọi bằng `fetch`, không cài SDK (xem Ghi chú).

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Mã đã dùng không dùng lại được
- [ ] Sai 5 lần thì bị khoá đúng 15 phút
- [x] `pnpm check` và `pnpm test:e2e` xanh cho phần đã triển khai
- [x] Qua `security-reviewer` cho phần đã triển khai

## Test bắt buộc
- Unit test hash và so sánh
- E2E luồng khôi phục với Turnstile ở chế độ test key

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T06 (2026-12-08)
- MLogin (`apps/app/src/web/features/auth/LoginScreen.tsx`) chưa có link "Dùng mã khôi phục" của màn mẫu; T07 thêm link và luồng.
- Đăng nhập bằng mã khôi phục nên tạo phiên bằng cùng đường với passkey (`sessions.create`, cookie `setSessionCookie` trong `modules/auth/cookie.ts`) và ghi nhật ký qua `authLookup`.
- `RATE_LIMIT_AUTH` đang dùng khoá chung `unknown` khi không có IP; `env.test` nới lên 1000/phút cho e2e, production giữ 10/phút.
- **security-reviewer T06 (Medium):** thêm passkey, xoá passkey, thu hồi phiên chỉ cần một phiên còn hạn (tới 30 ngày). Kẻ cướp phiên có thể cài passkey của mình. Nên đòi xác minh lại gần đây (ceremony `get` với purpose `reauth`, hoặc `authenticated_at` trên phiên, hạn khoảng 5 phút) trước khi thêm hay xoá passkey và tạo mã khôi phục; ghi `login_log` khi có passkey mới.
- security-reviewer T06 (Low): RP ID và origin đang lấy từ Host của request. Cân nhắc cố định bằng biến môi trường (Zod) và tắt `workers_dev` khi có tên miền riêng.
- Turnstile cần nới CSP (`script-src`/`frame-src` đã có `challenges.cloudflare.com`); có thể phải trả `style-src 'unsafe-inline'` (SECURITY §2).

### Penn duyệt lượt 1 ngày 2026-12-10

- Plan: `docs/tasks/T07/plan.md` (Codex lập 2026-12-09). Penn: "Tôi đồng ý hết các đề xuất".
- Email: **Resend**. App chạy trên `vibe-run-planner.khoauth.workers.dev`, không có tên miền trên Cloudflare nên không dùng được Cloudflare Email Routing. Giai đoạn cá nhân: gửi từ địa chỉ thử của Resend tới email tài khoản Resend của Penn, chưa cần xác minh tên miền. Khi public và có tên miền riêng thì xác minh tên miền gửi (việc sau, ngoài T07).
- `Mailer` là port. Adapter Resend gọi HTTP bằng `fetch`, không cài SDK. Địa chỉ nhận lấy từ cấu hình, không ghi cứng trong code.
- Khoá chống dò mã: thao tác nguyên tử trên D1.
- Sau khi dùng mã khôi phục: bắt buộc tạo passkey mới ngay trong phiên khôi phục.
- Email lỗi: vẫn cho khôi phục, ghi `email_failed` vào nhật ký MSecurity và hiện cảnh báo ở MSecurity.
- Luật 3: Penn cho phép migration cho mã khôi phục, khoá và nhật ký theo plan; trình schema cho Penn xem trước khi tạo migration. Secret `RESEND_API_KEY` và secret Turnstile do Penn tự đặt, agent không đọc hay đặt secret. Không thêm binding ngoài plan.

### Đề xuất lượt 2

- CHỜ PENN: Duyệt [schema D1, định dạng mã dài hơn mẫu và quy tắc cửa sổ khoá](T07/de-xuat-schema.md) để tạo migration và nối luồng khôi phục với Turnstile, passkey bắt buộc và thông báo Resend.
- CHỜ PENN: Sau khi duyệt schema, mở phiên cho phép sửa file schema/migration theo harness. Penn tự cấu hình khóa Resend, khóa Turnstile, site key và địa chỉ gửi/nhận theo plan đã duyệt.

### Kết quả phần đã triển khai

- API và MSecurity hiển thị 20 lượt gần nhất của tài khoản. Đã kiểm cách ly tài khoản, `no-store`, kết quả passkey và trường hợp nhật ký chậm. Adapter Turnstile, Resend và hàm PBKDF2 đã có test riêng.
- `pnpm check` đạt 670 test. `pnpm test:e2e` đạt 129 ca trên `iphone-14-pro-max` và `desktop`, gồm 4 ca nhật ký với axe. Một ca passkey hiện hữu chỉ chạy trên Chromium.
- `security-reviewer` và `ui-reviewer` đạt cho phần đã triển khai. Gitleaks và Semgrep sạch, OSV sạch sau ngoại lệ T08 đã ghi, E2E bảo mật đạt 50 ca.
- Hai tiêu chí dùng mã một lần, khóa đúng 15 phút và E2E Turnstile test key chờ triển khai lượt 2. Giữ T07 ở `doing` và soát lại sau khi nối luồng khôi phục.
