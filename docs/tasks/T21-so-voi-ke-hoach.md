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
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Ghi từ T10 (2026-12-11)
- `ActivityDetail` (T10) không gắn nhãn rep. Bài workout của Penn trên Garmin ghi mọi bước là `active`, kể cả bước chạy hồi theo thời gian, nên chỉ từ file thì không phân biệt được. T21 nhận rep bằng cách ghép `steps` (lap đã gộp theo `wktStepIndex`) với các bước của buổi trong kế hoạch.
- File mẫu thật: `packages/test-fixtures/fit/interval.fit` (khởi động, 9 bước xen kẽ nhanh/hồi, thả lỏng), `km-steps.fit` (10 bước × 1 km).
- Giới hạn của `steps`: khối "Repeat N × bước" không có bước nghỉ xen giữa bị gộp thành một bước, vì cùng `wktStepIndex`.

### Claude duyệt thay Penn ngày 2026-12-12 (Penn uỷ quyền)

1. Chỉ tự ghép khi có bằng chứng loại bài. Chọn bài có thời lượng gần nhất nếu có nhiều ứng viên. Hòa hoặc thiếu bằng chứng thì để chưa ghép kèm lý do. Dùng plan đã kích hoạt trước lúc chạy và giữ liên kết lịch sử hợp lệ.
2. Pace 4:15/km chỉ dùng cho bài mẫu hoặc khi khai báo cho từng bài. Test 3K/5K thiếu cấu hình thì không tự sinh tiêu chí mở bài và chia sức.
3. Chấm gắng sức bằng nhịp tim nửa sau đoạn test, HRmax đo được và nhánh RPE/xác nhận theo §2.2. Điều kiện test trên 32°C là Không đạt, trên 28°C là Gắn cờ.
4. Chưa rõ nhiệt thì giữ mục tiêu đã lưu và ghi rõ thiếu nhiệt. Trời nóng mà thiếu HR cần chấm thì trả Không đủ dữ liệu. Không đặt ngưỡng độ phủ hay dung sai mới.

### Sửa sau review PR #39

- Bù sai số số thực khi chấm HR và pace ở biên. Ghép buổi theo loại và thời lượng, kể cả khi vượt giới hạn dừng của bài E.
- Mọi lượt ghi metrics đều qua guard liên kết. Khi có ứng viên hỏng, vẫn lưu metrics và ghi lý do chưa ghép. Test D1 xác nhận liên kết trỏ sang bài của người khác bị gỡ và nội dung bài không xuất hiện.

### Để Penn xem lại

- Cách trình bày trạng thái liên kết, lý do và bản bài đã dùng để chấm trong T24.
- §2.1 quy định thiếu dữ liệu nhiệt, giấc ngủ hoặc gym chân thì vẫn dùng mốc và gắn cờ. T21 hiện trả Không đủ dữ liệu nếu thiếu các dữ liệu này và không có cờ nào khác.
- Có làm tròn theo đơn vị hiển thị trước khi chấm không? Pace 4:32,3/km hiển thị là 4:32/km nhưng vẫn trượt dải tới 4:32/km.
- Caller nội bộ cung cấp bằng chứng loại bài có cấu trúc và các điều kiện thực tế đã ghi. Khi lưu kết quả, T21 giữ bản bài đã chấm cùng phiên bản plan. Liên kết cũ thiếu bản bài vẫn được giữ và báo thiếu căn cứ chấm. Nếu bài đã chấm bị xóa, T21 bỏ liên kết và giữ bản chấm lịch sử.
