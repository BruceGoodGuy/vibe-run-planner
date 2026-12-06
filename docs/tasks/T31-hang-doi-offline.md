# T31 · Hàng đợi offline

| | |
|---|---|
| Giai đoạn | M7 · Hoàn thiện |
| Module | web/pwa |
| Phụ thuộc | T03, T22 |
| Nhãn | `pwa` |
| Màn hình mẫu | [`MCheckin`](../../design/screens/MCheckin.html) |
| Spec | PWA.md |

## Mục tiêu
Check-in khi mất mạng vẫn lưu và tự gửi khi có mạng.

## Phạm vi
- IndexedDB queue, `Idempotency-Key`, gửi khi `online` hoặc khi mở app
- Hiện trạng thái "chờ gửi"

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Test 4 trong `docs/PWA.md` xanh
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E offline

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
