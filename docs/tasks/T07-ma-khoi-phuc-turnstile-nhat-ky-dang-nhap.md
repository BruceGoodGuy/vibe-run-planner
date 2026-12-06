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
