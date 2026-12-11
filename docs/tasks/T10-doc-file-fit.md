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
- [x] File FIT mẫu ra đúng số km, pace, nhịp tim như Garmin Connect hiển thị (sai số làm tròn). Đối chiếu bằng bảng Strava, Penn chấp nhận 2026-12-11
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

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

### Việc phát sinh khi làm (2026-12-11)
- File domain là `packages/domain/src/activity/activity-detail.ts` (plan ghi `splits.ts`).
- `TASKS.md`: đổi T49, T50 sang `done` trong nhánh này vì cả hai đã merge (#31, #32) mà bảng trên main chưa cập nhật.
- Rep: chỉ tính lap `active`/`interval` **có** `wktStepIndex`; lap tự động hay bấm tay là `other`.
- Đoạn lẻ cuối kéo tới record cuối cùng (đứng yên cuối buổi vẫn tính, như timer đồng hồ).
- Security review lần 1 KHÔNG ĐẠT, đã sửa:
  - `mergeHeartRates` của fitsdk làm bộ nhớ phình khoảng 360 lần (PoC: file 735 KiB → heap 244 MB). Đã tắt cả `mergeHeartRates`, `expandSubFields`, `expandComponents`.
  - Trần message trước chỉ đếm message có tên. Nay đếm bằng cách duyệt cấu trúc file trước khi giải mã, gồm cả message lạ.
  - Công cụ ẩn danh đổi từ danh sách chặn sang danh sách cho phép theo từng message (trước đó sót HRV, SpO2, nhiệt độ, độ cao, calo).
- Luật depcruise mới: `fitsdk-only-in-adapters`, `adapters-testing-only-in-tests`.
- File thật của Penn: `interval.fit` (khởi động, 9 bước bài, thả lỏng) và `km-steps.fit` (bài 10 bước × 1 km), đã ẩn danh, dịch sang ngày 2030-01-07, giữ giờ UTC.
- Đo trên Node, máy Penn, đã JIT: giải mã file thật mất 23–36 ms. Vượt trần 10 ms CPU của gói Free; theo hướng A thì cần lên gói Paid. Workerd không đo được vì đồng hồ đứng yên khi CPU chạy.
- Bài của Penn ghi mọi bước là `active`, kể cả bước chạy hồi theo thời gian. Quy tắc rep theo `intensity` vì thế nhận nhầm bước hồi là rep. Ngoài ra auto-lap 1 km cắt một bước dài thành nhiều lap.
- Security review lần 2: **ĐẠT**. Còn các điểm Low:
  - File 10 MiB dựng ác ý vẫn giữ khoảng 54 MB heap và mất khoảng 330 ms CPU. Khi nối vào cron (T20), đánh dấu file lỗi để không thử lại mãi.
  - Giờ UTC trong ngày được giữ nguyên trong file mẫu (Penn đã chấp nhận).
  - `durationValue` của bước bài có thể là ngưỡng HR.
- Trong file Garmin của Penn, đọc ở chế độ thô, `timestamp` của session, lap và activity đều bằng `startTime` (file gốc vốn vậy, không phải lỗi ẩn danh). `decodeFit` lấy thời lượng từ `totalElapsedTime`; chỉ dùng `session.timestamp` khi thiếu trường này.
- Đối chiếu số đo: Penn gửi bảng Laps chụp từ **Strava**, không phải Garmin Connect. Cả 30 lap của 2 file khớp sau khi làm tròn theo cách Strava (`packages/test-fixtures/src/fit/real-fit.test.ts`):
  - quãng đường cắt bỏ phần lẻ;
  - thời gian làm tròn tới giây;
  - pace tính từ thời gian đã làm tròn;
  - HR lệch tối đa 1 bpm.
  Giao diện sau này nên hiện theo cùng cách này để khớp số Penn quen xem.
- **Quyết định (Penn, 2026-12-11, trả lời "ok" cho đề xuất):**
  - Rep theo hướng (a): T10 không gắn nhãn rep. `lap.kind` lấy thẳng theo `intensity` (`active` gồm cả rep và bước chạy hồi). `steps` gộp các lap liền nhau cùng `wktStepIndex`. Nhận rep là việc của T21, bằng cách so với kế hoạch.
  - Chấp nhận đối chiếu với Strava thay cho Garmin Connect cho tiêu chí nghiệm thu đầu tiên.
- Gộp bước: khối "Repeat N × bước" không có bước nghỉ xen giữa sẽ bị gộp thành một bước, vì Garmin dùng lại cùng `wktStepIndex` và `lapTrigger` không tách được. Hai bài của Penn không gặp trường hợp này (đã ghi cho T21).
- Kiểm cuối: `pnpm check` xanh (1 138 test). `pnpm test:e2e`: 210 đạt, 2 test UI (crazy-mode, pwa offline) hỏng do hết giờ chờ, chạy lại thì xanh, T10 không đổi giao diện. Code-reviewer lần 2 không có mục phải sửa.
