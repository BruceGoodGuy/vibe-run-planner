# T51 · Miễn hạn mốc thành tích khi chỉ sửa bài

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | plans, domain |
| Phụ thuộc | T26 |
| Nhãn | science |
| Màn hình mẫu | `design/screens/MWorkoutEdit.html` |
| Spec | §1.1, §2.2, §7 (V01, V02) |

## Mục tiêu

Cho phép sửa một bài của plan đang áp dụng khi mốc thành tích chỉ bị quá hạn.

## Phạm vi

- Worker áp dụng ngoại lệ V01 khi xem trước hoặc lưu bài của plan đang `active`. Kết quả V01 ghi rõ mốc quá hạn và được miễn.
- Kiểm mốc thiếu hoặc không hợp lệ, các mục bắt buộc khác và PAR-Q+ theo quy tắc hiện hành.
- Tính pace từ snapshot gốc và nhắc Penn test lại trên màn sửa bài.

## Ngoài phạm vi

- Thay đổi luồng tạo, import, sửa nháp hoặc kích hoạt plan.
- Sửa schema DB, golden, design hay `ENGINE_VERSION`.

## Tiêu chí nghiệm thu

- [x] Mốc quá hạn không chặn đổi tên hay sửa nội dung một bài trên plan đang áp dụng.
- [x] Mốc thiếu hoặc không hợp lệ và những điều kiện chặn hiện có vẫn được xét. Client không chọn được ngoại lệ.
- [x] V01 và màn sửa bài nói rõ tình trạng mốc. Pace giữ cơ sở tính từ snapshot.
- [x] `pnpm check` và `e2e/plans.spec.ts` đạt.

## Test bắt buộc

- Domain: V01 chỉ miễn quá hạn mốc trong luồng sửa bài đang áp dụng, V02 vẫn kiểm mốc của snapshot.
- Worker: đổi tên, đổi bước, sửa nháp, kích hoạt, PAR-Q+ dương, mốc thiếu hoặc không hợp lệ.
- E2E: câu nhắc quá hạn trên màn sửa bài.

## Ghi chú

### Penn duyệt lượt 1 ngày 2026-12-12

> đồng ý miễn hạn mốc khi chỉ sửa bài

Penn duyệt ngoại lệ V01 khi chỉ sửa bài của plan đang áp dụng. Tạo hoặc kích hoạt plan mới vẫn bắt buộc theo quy tắc hiện có. Lượt này chỉ chạy E2E cho `e2e/plans.spec.ts`, không gọi reviewer và giữ commit ở local.

### Câu đã bổ sung vào đoạn V01, §7 (Claude sửa theo duyệt của Penn)

> Khi xem trước hoặc lưu bản sửa một bài của plan đang áp dụng, V01 chỉ miễn trạng thái quá hạn của mốc thành tích, ghi rõ mốc quá hạn được miễn, và pace vẫn tính từ mốc trong snapshot gốc.

### Kết quả kiểm tra

- 108 test hẹp đạt. `pnpm check` xanh với 1.407 test đạt, 1 bỏ qua có sẵn và 13 golden đạt.
- `e2e/plans.spec.ts`: 14 test đạt trên iPhone 14 Pro Max và desktop, gồm ca câu nhắc với phản hồi giả lập. Worker test kiểm trường hợp mốc thực sự quá hạn.

### Sửa sau review PR #40

- Worker chỉ bật câu nhắc “Pace vẫn theo mốc cũ” khi dấu vết tính pace của plan trỏ tới mốc quá hạn trong snapshot. Màn sửa dùng cờ của Worker cho câu này. V01 vẫn hiển thị việc miễn hạn trong kết quả kiểm tra.
- Kiểm lịch đã lưu và lịch sau khi sửa với cùng mục đích theo trạng thái plan. Khi V13 chặn sửa plan đang áp dụng, V01 vẫn áp dụng ngoại lệ tuổi mốc.
- Vận hành: Sau khi đã lưu bản sửa được miễn hạn mốc, không rollback Worker về bản trước T51. Schema chặt của bản cũ không đọc được trường `benchmarkAgeWaiverDays` trong kết quả kiểm tra đã lưu.
