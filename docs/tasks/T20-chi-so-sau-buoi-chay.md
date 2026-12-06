# T20 · Chỉ số sau buổi chạy

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | domain, analysis |
| Phụ thuộc | T10, T12 |
| Nhãn | `science` |
| Màn hình mẫu | [`MWorkout`](../../design/screens/MWorkout.html) |
| Spec | spec §11.2 |

## Mục tiêu
Tính đủ bộ chỉ số có công thức cho mỗi buổi chạy.

## Phạm vi
- session-RPE, thời gian ở từng vùng, trôi nhịp tim (chạy đều > 40 phút), quy đổi nhiệt, so với chính mình 8 tuần (cần ≥ 4 buổi), luật "chưa kết luận"
- Mỗi chỉ số trả kèm công thức, đầu vào, nguồn, mức bằng chứng

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Ví dụ Test 5K 15/12 trên canvas ra đúng 405, 20:53, 172 so với 176
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test từng công thức

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
