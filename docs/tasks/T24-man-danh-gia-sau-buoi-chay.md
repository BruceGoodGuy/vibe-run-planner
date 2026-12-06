# T24 · Màn Đánh giá sau buổi chạy

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | web/features/analysis |
| Phụ thuộc | T21, T22, T23 |
| Nhãn | — |
| Màn hình mẫu | [`MWorkout`](../../design/screens/MWorkout.html), [`Workout`](../../design/screens/Workout.html) |
| Spec | spec §11 |

## Mục tiêu
Màn đánh giá đầy đủ như canvas, trên iPhone và desktop.

## Phạm vi
- Hero, So với kế hoạch, Từng km, Chỉ số (mở xem công thức), Bối cảnh, Nhận xét AI (dẫn chứng, câu bị loại), Ảnh hưởng tới plan
- Nút xem đề xuất đổi pace

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Khớp canvas; axe sạch; mở/đóng công thức bằng bàn phím được
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E trên cả 2 profile với dữ liệu mẫu Test 5K

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
