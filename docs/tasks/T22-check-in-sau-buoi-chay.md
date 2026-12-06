# T22 · Check-in sau buổi chạy

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | analysis |
| Phụ thuộc | T21 |
| Nhãn | — |
| Màn hình mẫu | [`MCheckin`](../../design/screens/MCheckin.html) |
| Spec | spec §11.2 |

## Mục tiêu
Ghi RPE, đau, giày, ghi chú trong 10 giây.

## Phạm vi
- Màn `MCheckin`; RPE không chọn sẵn; đọc RPE từ FIT nếu có
- Đau 2 buổi liên tiếp thì tạo đề xuất bỏ bài nặng
- Cảnh báo giày theo km của đôi đã chọn

## Ngoài phạm vi
- Hàng đợi offline (T31)

## Tiêu chí nghiệm thu
- [ ] Lưu check-in thì tải buổi tập được tính lại
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E trên iPhone

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
