# T10 · Đọc file FIT

| | |
|---|---|
| Giai đoạn | M2 · Dữ liệu |
| Module | sync, adapters/garmin |
| Phụ thuộc | T09 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | spec §11.2 |

## Mục tiêu
Từ file FIT có được lap, pace, nhịp tim, cadence từng km và từng rep.

## Phạm vi
- `@garmin/fitsdk` giải mã; chuẩn hoá thành `ActivityDetail` (contracts)
- Tách km và lap theo bài; giới hạn 10 MB, timeout, file hỏng trả lỗi rõ
- Lưu file FIT mẫu (đã ẩn GPS) trong `packages/test-fixtures`

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] File FIT mẫu ra đúng số km, pace, nhịp tim như Garmin Connect hiển thị (sai số làm tròn)
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test với 3 file mẫu: chạy đều, interval, file hỏng

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Plan đã duyệt (Penn, 2026-12-11)
- Chia tầng: `packages/adapters/src/fit/decode-fit.ts` giải mã bằng fitsdk, bỏ GPS và định danh, trả `Result`; `packages/domain/src/activity/splits.ts` hàm thuần `buildActivityDetail`; schema `FitActivity` và `ActivityDetail` trong contracts; port `FitDecoder` và service trong module sync.
- File hỏng sinh trong test từ file thật (cắt cụt, CRC sai, header sai, 0 byte), không commit thêm file nhị phân.

### Câu hỏi và trả lời
- Cài `@garmin/fitsdk`? **Có.** Kiểm licence và chạy thử trên workerd trước khi viết code.
- File mẫu? **(a)** Penn xuất 2 file FIT gốc (chạy đều, interval theo bài workout trên đồng hồ) kèm số trên Garmin Connect; script local bỏ GPS, serial, user profile, developer field rồi encode lại; Penn kiểm trước khi commit.
- Ngày giờ trong file mẫu? **Dịch sang ngày giả.**
- Lưu DB? **Chưa.** T10 chỉ trả `ActivityDetail`, không đổi schema; việc lưu để sang T20.
- Gói Workers? **Free** (trần CPU thấp, phải đo thời gian giải mã trong workerd).
- Quy tắc app (split km nội suy theo khoảng cách và timer, HR/cadence trung bình theo thời gian; rep từ `lap.intensity`; trần 200 000 message thay timeout): **Duyệt.**
- Trần CPU gói Free: **hướng A**, làm như plan, đo bằng file thật trong workerd; vượt thì lên gói Paid.
- File mẫu chứa HR, pace thật trên repo public: **Đồng ý.**

### Kiểm fitsdk (2026-12-11)
- `@garmin/fitsdk` 21.223.0, ghim đúng bản: ESM thuần JS, có `Encoder`, không dùng Node API (trừ `Stream.fromBuffer`, không dùng).
- Licence: FIT Protocol License riêng của Garmin, không phải OSI. Được dùng trong phần mềm của mình; cấm phân phối lại SDK (§2c), SDK coi là thông tin mật (§4). Repo public nên: chỉ để trong `node_modules`, không chép source vào repo, không để lọt vào bundle client.
- Spike Node: file giả 1 giờ (3 600 record, 6 trường) giải mã 8–19 ms. Gói Free trần CPU 10 ms/lần chạy: có nguy cơ vượt. Penn chọn hướng A.
