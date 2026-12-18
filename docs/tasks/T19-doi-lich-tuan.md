# T19 · Đổi lịch tuần

| | |
|---|---|
| Giai đoạn | M4 · Đồng bộ |
| Module | plans |
| Phụ thuộc | T18, T16 |
| Nhãn | — |
| Màn hình mẫu | [`MReschedule`](../../design/screens/MReschedule.html) |
| Spec | spec §4, §7 |

## Mục tiêu
Kéo, đổi chỗ, đánh dấu ngày bận; mọi thay đổi chạy lại bộ kiểm tra.

## Phạm vi
- Màn `MReschedule` (tương tác ↑ ↓, dời bài, ngày bận, hoàn tác)
- Chạy `validatePlan` sau mỗi thay đổi, hiện cảnh báo trước khi lưu
- Lưu xong thì đẩy lại tuần lên intervals.icu

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Không lưu được nếu vi phạm quy tắc Chặn
- [x] `pnpm check` xanh; e2e T19 xanh ở máy (Chromium iPhone 430 × 932 và desktop), toàn bộ e2e chờ CI
- [x] Qua `security-reviewer` (PASS, đã sửa 2 mục Low)

## Test bắt buộc
- E2E trên iPhone: dời bài, hoàn tác, lưu

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt lượt 1 ngày 2026-12-17

Penn cho phép làm xuyên đêm, tự duyệt plan, chỉ báo cáo sáng hôm sau. Agent chọn phương án tối giản, không đổi schema DB hay spec:
- Ngày bận chỉ là trạng thái tạm trên màn để app cảnh báo, không lưu và không phải quy tắc Chặn.
- Bỏ ô "Lưu các ngày bận làm mặc định cho những tuần sau" của màn mẫu: nó sửa lịch rảnh trong hồ sơ và buộc lập lại plan. Nếu cần thì tạo task riêng.
- Ngày không nhận được bài (đã qua, ngoài lịch rảnh, ngày mốc, khác giai đoạn) vẫn hiện nhưng nút dời tới đó bị khoá, kèm lý do.
- Đổi lịch được cả plan đang áp dụng lẫn bản nháp; chỉ plan đang áp dụng mới đẩy lại lên intervals.icu.

### Kết quả

- API: `GET /api/plans/:id/weeks/:weekStart`, `POST …/preview`, `PATCH …` (If-Match như sửa một bài). Client chỉ gửi `{ workoutId, date }`; server dựng lại chỉ dẫn từng bài nên không đổi được nội dung bài. Bài và ngày đích phải nằm trong tuần của đường dẫn.
- Service: lõi sửa bài tách thành `revise` dùng chung cho sửa một bài và đổi lịch tuần; ghi qua `persist` chung. Đổi chỗ hai bài là hai lượt dời trong cùng yêu cầu.
- Domain: `weekRescheduleDays` liệt kê ngày, giai đoạn, lý do và bài khoá.
- Lưu xong plan đang áp dụng thì gọi `onScheduleChanged` để đẩy lại bài lên intervals.icu (tái dùng T18).
- Web: màn `RescheduleWeekScreen` (↑ ↓, Dời rồi chọn ngày, Bận/Rảnh, Hoàn tác từng bước), nút "Đổi lịch tuần" trong tuần đang mở ở màn plan.
- Cảnh báo "hai bài nặng liền nhau" của màn mẫu do quy tắc V07 của server đảm nhận, không tính ở client.
