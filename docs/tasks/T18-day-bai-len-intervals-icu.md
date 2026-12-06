# T18 · Đẩy bài lên intervals.icu

| | |
|---|---|
| Giai đoạn | M4 · Đồng bộ |
| Module | sync, adapters/intervals-icu |
| Phụ thuộc | T14, T09 |
| Nhãn | `security` |
| Màn hình mẫu | [`MToday`](../../design/screens/MToday.html) |
| Spec | — |

## Mục tiêu
Bài đã duyệt tự lên đồng hồ qua intervals.icu.

## Phạm vi
- **Trước khi code:** xác nhận cú pháp workout text của intervals.icu (việc còn mở), dự phòng sinh FIT
- Adapter `WorkoutSink`: tạo, sửa, xoá theo ID bài; bulk upsert theo tuần
- Trạng thái từng bài: chờ sync / đã lên đồng hồ / lỗi; thử lại có giới hạn

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Đẩy 2 lần không tạo bài trùng
- [ ] Đổi bài thì bản trên intervals.icu đổi theo
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test chuyển `Workout` → định dạng intervals.icu
- Integration test với fake HTTP

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
