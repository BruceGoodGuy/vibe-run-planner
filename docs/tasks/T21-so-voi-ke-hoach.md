# T21 · So với kế hoạch

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | domain, analysis |
| Phụ thuộc | T20, T14 |
| Nhãn | `science` |
| Màn hình mẫu | [`MWorkout`](../../design/screens/MWorkout.html) |
| Spec | spec §11.3 |

## Mục tiêu
Mỗi buổi chạy được chấm theo tiêu chí đo được của bài kế hoạch.

## Phạm vi
- Ghép activity với bài kế hoạch (cùng ngày, loại bài, thời lượng)
- Tiêu chí theo loại bài; kết quả Đạt / Gắn cờ / Không đạt kèm giá trị
- Không có điểm tổng

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Ví dụ trên canvas ra đúng 3 Đạt + 1 Gắn cờ
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test mỗi loại bài

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
