# T70 · Chọn buổi hết sức trong danh sách thay vì gõ mã

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/profile, activity-review (lịch sử), contracts |
| Phụ thuộc | T67, T68 |
| Nhãn | ui |
| Màn hình mẫu | — (dùng thẻ danh sách của `packages/ui`) |
| Spec | §4 (HRmax đo được, hiệu lực 1 năm) |

## Mục tiêu
Penn (2026-12-18): "vẫn chưa lập plan được" ở chế độ Nâng cao, mục "HRmax đo được hoặc LTHR" báo Thiếu. Cách duy nhất để có HRmax là form "Xác nhận buổi hết sức", mà form này bắt gõ mã buổi chạy intervals.icu, gần như không ai biết. Thay bằng danh sách buổi đã đồng bộ để bấm chọn.

## Phạm vi
- `GET /api/activities` trả thêm `maxHr` và `rpe` (check-in mới nhất) cho mỗi buổi.
- Buổi không chọn được thì khoá và ghi lý do: không có nhịp tim; quá 12 tháng; đã chấm RPE dưới 9/10 (spec §2.2: xác nhận không thay được bằng chứng đó). Buổi RPE từ 9 ghi "Đã tính tự động".
- Form `effort` hiện danh sách radio (tên, ngày, km, HR max), có "Xem buổi cũ hơn", trạng thái tải, trống, lỗi. Gửi `effortActivityId` là id nội bộ (server đã nhận id nội bộ).

## Ngoài phạm vi
- Đổi luật HRmax trong engine.

## Tiêu chí nghiệm thu
- [x] Không còn ô gõ mã buổi chạy; chọn một buổi trong danh sách rồi xác nhận gửi đúng id.
- [x] Mỗi dòng cho thấy HR max của buổi, buổi không có HR ghi "Không có HR".
- [x] Buổi đã chấm RPE dưới 9 bị khoá, có lý do đọc được bằng trình đọc màn hình.
- [x] E2E trên iphone-14-pro-max và desktop, axe sạch trong sheet.

## Ghi chú
- 2026-12-18: Penn gõ mã `i223959179` vẫn Thiếu. Nguyên nhân khả dĩ: buổi đó có RPE check-in dưới 9, hoặc không có HR max, hoặc mã không khớp (đồng bộ qua intervals.icu thì nguồn không phải `garmin`). Trước đây app im lặng; nay danh sách báo trước.
- 2026-12-18: Penn duyệt mọi plan (quyền đứng). Cách gỡ tạm cho Penn: chuyển chế độ Cơ bản (miễn nhịp tim); Crazy vẫn cần Nâng cao.
