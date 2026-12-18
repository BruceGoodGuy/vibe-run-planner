# T74 · Tên bài trên lịch có tên plan và from0

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | sync/workout-push, db/workout-push-repo |
| Phụ thuộc | T18 |
| Nhãn | — |
| Màn hình mẫu | — |
| Spec | — |

## Mục tiêu
Penn (2026-12-18): trên Garmin bài chỉ hiện "Chạy nhẹ"; muốn "thêm tên plan kèm chữ ký f0". "f0 là from0. App chạy bộ này là 1 phần của domain đó".

## Phạm vi
- Tên gửi lên intervals.icu: `<loại bài> · <tên plan> · from0`. Loại bài đứng đầu vì đồng hồ cắt tên dài; tên plan quá 40 ký tự thì cắt kèm "…".
- Tên bài trong app không đổi.

## Ngoài phạm vi
- Đổi tên các bài đã gửi trước T74: cần một migration dữ liệu đặt lại trạng thái gửi; chờ Penn duyệt.

## Tiêu chí nghiệm thu
- [x] Unit test `calendarTitle`; test gửi bài dùng tên mới.

## Ghi chú
- 2026-12-18: Penn duyệt mọi plan (quyền đứng); chọn chữ ký "from0".
