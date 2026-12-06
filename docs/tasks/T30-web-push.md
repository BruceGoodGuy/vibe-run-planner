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
- [ ] Từ chối quyền thì app vẫn chạy bình thường
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test payload; e2e mock Push API

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
