# T13 · Đặt mục tiêu ba mức

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain |
| Phụ thuộc | T12 |
| Nhãn | `science` |
| Màn hình mẫu | [`MCrazyGoal`](../../design/screens/MCrazyGoal.html) |
| Spec | spec §3 |

## Mục tiêu
Tính mục tiêu An toàn / Mục tiêu / Tham vọng kèm từng bước tính có thể hiện cho người dùng.

## Phạm vi
- Riegel cho ≤ HM; mô hình có km tuần cho marathon
- Hiệu chỉnh sức bền, nhiệt; trần tiến bộ
- Trả về `GoalBreakdown` gồm từng dòng (tên, giá trị, nguồn, mức bằng chứng)

## Ngoài phạm vi
- Không có xác suất đạt

## Tiêu chí nghiệm thu
- [ ] Ví dụ Crazy mode trên canvas (5K 21:05 → HM 1:39:30) tái tạo đúng từng dòng
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test các ví dụ trong spec và canvas
- Property test: mục tiêu Tham vọng ≤ Mục tiêu ≤ An toàn

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
