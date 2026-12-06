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
