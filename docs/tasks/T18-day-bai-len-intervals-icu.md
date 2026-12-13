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
- [x] Đẩy 2 lần không tạo bài trùng
- [x] Đổi bài thì bản trên intervals.icu đổi theo
  (hai mục trên kiểm với intervals.icu giả lập; bản thật chờ Penn thử)
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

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

### Cách làm

- Bốn cột mới ở `workouts`: `push_status` (pending, sending, sent, error), `push_attempts`, `push_error`, `push_at`. Migration 0003 chỉ thêm cột nullable hoặc có default.
- Mỗi lượt nhận bài bằng một câu `UPDATE … RETURNING` (chuyển sang `sending`), nên lượt sau khi sửa plan và lượt cron không gửi chung một bài. Lượt chết giữa chừng thì bài được nhận lại sau 5 phút.
- Bài bị sửa trong lúc đang gửi: nội dung không khớp lúc ghi kết quả thì gửi lại ngay.
- Thay plan: xoá khỏi intervals.icu các bài của plan cũ từ hôm nay trở đi; bài đã qua ngày giữ làm lịch sử. Xoá lỗi tạm thời thì thử lại ở các lượt sau cho tới khi bài qua ngày.
- intervals.icu từ chối cả lô (4xx) thì gửi lẻ từng bài để bài hỏng không cản bài khác.
  Gặp lỗi chung (key, mạng, giới hạn) khi đang gửi lẻ thì dừng, không gọi tiếp.
- `push_attempts` lớn hơn 0 cũng là dấu "có thể đã gửi mà mất phản hồi". Sửa bài hoặc bấm "Gửi lại" giữ dấu này bằng cách đặt về tối đa 1, nên còn 4 lượt thử.
- Key bị từ chối thì dừng cả việc xoá bài của plan cũ; gửi được bài nào là mở khoá lại, lượt sau xoá tiếp.
- Key sai định dạng thì coi như chưa kết nối, không làm hỏng app.
- Nút "Gửi lại" ở chi tiết bài mở khoá mọi bài lỗi. Màn Kết nối đầy đủ để T29.
- Giới hạn để T29 xử lý: app coi chỉ có một tài khoản intervals.icu. Đổi sang key của tài khoản khác thì phải đặt lại trạng thái gửi.

### Bài mẫu để Penn thử

Dán từng khối vào ô mô tả của một bài Run mới trên lịch intervals.icu, rồi xem trên đồng hồ.

Bài 1, pace liền mạch:

```
- Vùng E 3000mtr 5:56-5:24/km Pace
```

Bài 2, biến tốc có khối lặp:

```
- Vùng E 1500mtr 5:56-5:24/km Pace

3x
- Vùng I 700mtr 4:13-4:09/km Pace
- Vùng E 700mtr 5:56-5:24/km Pace

- Vùng E 1500mtr 5:56-5:24/km Pace
```

Bài 3, không có mục tiêu pace:

```
- Vùng E nhịp tim 124-150 10m
- Test RPE 9-10 3000mtr
- Vùng E RPE 2-3 10m30s
```

Cần đúng: số bước, cự ly hoặc thời gian, dải pace, số lần lặp, và chữ ghi chú hiện trên đồng hồ. Các số trên chỉ là số mẫu.
