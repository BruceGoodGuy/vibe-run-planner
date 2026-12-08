# T06 · Đăng nhập bằng passkey

| | |
|---|---|
| Giai đoạn | M1 · Đăng nhập |
| Module | auth |
| Phụ thuộc | T05, T08 |
| Nhãn | `security` |
| Màn hình mẫu | [`MLogin`](../../design/screens/MLogin.html), [`MSecurity`](../../design/screens/MSecurity.html) |
| Spec | SECURITY.md |

## Mục tiêu
Penn đăng nhập bằng Face ID; không ai khác tạo được tài khoản.

## Phạm vi
- `@simplewebauthn/server` + `@simplewebauthn/browser`; RP ID là host hiện tại của Worker
- Đăng ký passkey đầu tiên chỉ bằng `SETUP_TOKEN` (dùng một lần, so sánh thời gian hằng)
- Phiên `__Host-session` theo SECURITY §1; lưu hash ID phiên trong D1; đăng xuất, thu hồi phiên
- Thêm passkey cho thiết bị mới từ thiết bị đã đăng nhập
- Màn `MLogin` và phần passkey/phiên trong `MSecurity`

## Ngoài phạm vi
- Mã khôi phục (T07)

## Tiêu chí nghiệm thu
- [ ] Không có cách nào tạo passkey khi đã có passkey mà không đăng nhập
- [ ] Phiên hết hạn hoặc bị thu hồi thì API trả 401 ngay
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E đăng ký + đăng nhập bằng virtual authenticator (Chromium)
- Test cookie flags
- Test `SETUP_TOKEN` chỉ dùng được 1 lần

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T08 (2026-12-08)
- Dùng `createRepos(env.DB, deps).authLookup` (tra credential/session, ghi log) và `forUser(userId)` sau khi biết user. Session lưu hash của id, không lưu id thô.
- Thêm bước `wrangler d1 migrations apply DB --local` trước `pnpm dev` trong `webServer` của Playwright để e2e có bảng.

### Chuyển từ T05 (2026-12-07)
- Cài `SessionVerifier` (`apps/app/src/worker/lib/session.ts`) bằng repository D1, thay `denyAllSessions` ở `src/worker/index.ts`.
- security-reviewer T05 (Low): kiểm cookie `__Host-session` bằng Zod (độ dài, bảng chữ base64url của ID 256 bit) trước khi hash và truy vấn.
- Endpoint tạo phiên cho e2e đặt dưới `/api/__test__/*` (module `test-support`), thêm vào `TEST_ONLY_PUBLIC_ROUTES` nếu cần công khai khi `ENV=test`.
- Route đăng nhập đặt dưới `/api/auth/` để dùng binding `RATE_LIMIT_AUTH` (10/phút); thêm vào `PUBLIC_ROUTES` kèm lý do.
