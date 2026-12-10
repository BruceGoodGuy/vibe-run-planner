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

Đổi phạm vi (Penn duyệt ngày 2026-12-10, chuẩn bị đa thiết bị cho bản public): đọc FIT phải chịu được file thiếu trường (không có power, running dynamics, nhịp tim hoặc cadence; file từ hãng khác Garmin qua intervals.icu). Thiếu trường thì để trống và ghi rõ, không lỗi cả file. Thêm FIT mẫu thiếu trường vào `packages/test-fixtures`.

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
