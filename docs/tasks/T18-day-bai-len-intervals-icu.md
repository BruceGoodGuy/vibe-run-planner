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

Đổi phạm vi (Penn duyệt ngày 2026-12-13): trạng thái là "chờ gửi / đã gửi lên intervals.icu / lỗi", vì chưa có tín hiệu API xác nhận bài đã tới đồng hồ. Chưa làm dự phòng FIT; chỉ xét lại nếu bài mẫu dán tay không lên đúng.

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
### Penn duyệt lượt 1 ngày 2026-12-13

Penn: "duyệt hết các đề xuất T18, làm tiếp nhé". Các điểm đã duyệt:

1. API key intervals.icu là Cloudflare secret `INTERVALS_API_KEY`, Penn tự đặt. OAuth để sau.
2. Migration: thêm cột trạng thái gửi, số lần thử, mã lỗi và thời điểm gửi vào `workouts`.
3. Gửi ngay khi kích hoạt hoặc sửa plan, cộng cron 30 phút để thử lại và gửi tiếp.
4. Gửi 14 ngày tới, tính cả hôm nay.
5. Trạng thái ghi "Đã gửi lên intervals.icu".
6. Bài không có pace hoặc nhịp tim: gửi thời gian hoặc cự ly kèm ghi chú chữ.
7. Chưa làm dự phòng FIT.

Thử lại tối đa 5 lần mỗi bài. Key bị từ chối thì dừng và báo cần kết nối lại. App chỉ đụng sự kiện do app tạo.

### Cú pháp và API đã đối chiếu (2026-12-13)

Nguồn: [OpenAPI](https://intervals.icu/api/v1/docs), [hướng dẫn cú pháp](https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701), [pace tuyệt đối](https://forum.intervals.icu/t/specify-workouts-using-absolute-pace/115846), [đẩy bài qua API](https://forum.intervals.icu/t/uploading-planned-workouts-to-intervals-icu/63624).

- Mỗi bước: `- <ghi chú> <độ dài> <mục tiêu>`. Mét là `mtr` (`m` là phút). Pace tuyệt đối: `5:56-5:24/km Pace`. Khối lặp `3x` cần dòng trống trước và sau, không lồng nhau.
- **Nhịp tim chỉ nhận theo %** của HRmax/LTHR cài trong intervals.icu, không nhận bpm. Đổi sang % có thể lệch với dải bpm của app (mức cài khác, làm tròn khác, dải Friel không có cận dưới). Vì vậy bước theo nhịp tim gửi dải bpm dưới dạng ghi chú chữ, không có mục tiêu trên đồng hồ. Bước theo pace không bị ảnh hưởng.
- `external_id` chỉ dùng được với OAuth. Với API key cá nhân: `POST /athlete/0/events/bulk?upsertOnUid=true`, `uid` là ID bài. Xoá bằng `PUT /athlete/0/events/bulk-delete` theo ID sự kiện.
