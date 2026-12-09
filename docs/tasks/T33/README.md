# T33 · Danh sách thu mẫu VDOT O2

Penn thu 120 lượt ngày 2026-12-09. [File gốc](ket-qua-chup.json) khớp toàn bộ lưới và tên ảnh. Cả 120 lượt trong [dữ liệu đã đối chiếu](mau-do.jsonl) đã được xác minh qua ảnh, gồm 13 ảnh Penn chụp lại cùng ngày.

## Lưới chính

Với mỗi ô thời gian, chạy tại **15, 20, 25, 28, 32 và 35°C** theo cả hai chiều. Có 54 tổ hợp và 108 lượt tính. Thời gian đầu vào tra từ [bảng VDOT của Run Planner](../../../packages/domain/src/vdot/vdot-table.ts) để lấy các mức gần VDOT 35, 45 và 55.

| Cự ly | VDOT ≈ 35 | VDOT ≈ 45 | VDOT ≈ 55 |
|---|---:|---:|---:|
| 5K | 26:59 | 21:49 | 18:22 |
| 10K | 56:02 | 45:13 | 38:06 |
| HM | 2:04:13 | 1:40:14 | 1:24:16 |

Hai mốc 28°C và 32°C được lấy để so với ngưỡng nghiệp vụ đang dùng trong Run Planner. Điểm 15°C giúp quan sát phản hồi ở dưới dải 20–35°C. Nếu thay đổi xuất hiện giữa hai điểm liền nhau, có thể bổ sung mẫu sát ranh để khoanh vùng.

## Điểm kiểm riêng

Đo cả hai chiều, tổng cộng 12 lượt. Dùng các điểm này để kiểm mô hình sau khi chọn cách nội suy từ lưới chính.

| Cự ly | VDOT xấp xỉ | Thời gian nhập | Nhiệt độ |
|---|---:|---:|---:|
| 5K | 40 | 24:06 | 17°C |
| 10K | 50 | 41:20 | 22°C |
| HM | 40 | 1:50:54 | 27°C |
| 5K | 50 | 19:56 | 30°C |
| 10K | 40 | 50:01 | 33°C |
| HM | 50 | 1:31:31 | 34°C |

## Cách chụp và lưu

1. Mở [VDOT O2 Calculator](https://vdoto2.com/calculator?advanced=1), chọn cự ly, nhập thời gian trong bảng và chọn `Temperature` ở `Advanced Features`. Dùng °C nếu giao diện cho chọn đơn vị.
2. `forecast` nhận thời gian mục tiêu ở điều kiện chuẩn và trả thời gian dự kiến khi có nhiệt độ đã nhập. `reverse` nhận thời gian thực tế đã chạy ở nhiệt độ đã nhập và trả thời gian quy về điều kiện chuẩn. Dùng chế độ thuận cho `forecast` và chế độ `Reverse` hoặc `Race Result` cho `reverse`, tùy nhãn bản web. [Hướng dẫn hai chiều của V.O2](https://news.vdoto2.com/2015/07/adjust-your-training-paces-for-high-temperatures/)
3. Chụp vùng hiện cự ly, thời gian đầu vào, chế độ, nhiệt độ kèm đơn vị và kết quả cùng cự ly. Lưu ảnh trực tiếp vào thư mục này theo `imageFile` trong danh sách. Ví dụ `grid-5k-v35-15c-forecast.png` và `grid-5k-v35-15c-reverse.png`.
4. Ghi ngày truy cập thực tế theo `YYYY-MM-DD`. Nếu cả đợt chụp cùng ngày, báo một ngày chung cùng ảnh. Codex sẽ đọc ảnh và điền kết quả, đơn vị và ngày vào các dòng tương ứng. Nếu máy tính từ chối một đầu vào, chụp thông báo và ghi nhận lượt đó.

Ví dụ ngoài lưới của V.O2 là 5K 18:00 ở 80°F, quy về 17:25. File gốc ghi cùng giá trị ở chiều `reverse` và 18:35 ở chiều `forecast`. Hai lượt hiệu chuẩn này có trong JSON gốc, còn bộ 120 ảnh dành cho lưới chính và các điểm kiểm riêng. [Ví dụ V.O2](https://news.vdoto2.com/2015/07/adjust-your-training-paces-for-high-temperatures/)

## Đọc file dữ liệu

- `sampleSet` là `grid` hoặc `holdout`. `direction` là `forecast` hoặc `reverse`. `targetVdot` chỉ đánh dấu mức dùng để chọn thời gian, còn `distanceM` và `inputTimeS` là cự ly và thời gian nhập.
- `temperatureC` là mức đề xuất. `enteredTemperature` ghi số và đơn vị hiển thị thực tế, đặc biệt nếu phải dùng °F. `relativeHumidityPct` chỉ điền khi máy tính có đầu vào độ ẩm.
- `resultTimeS` ghi kết quả cùng cự ly theo giây, `accessedOn` ghi ngày truy cập và `imageFile` trỏ tới ảnh trong thư mục này. `observed` nghĩa là đã xác nhận cự ly, thời gian nhập, nhiệt độ, chiều và kết quả qua ảnh.

## Kết quả đối chiếu

- 120 lượt đã xác minh gồm 108 lượt lưới chính và 12 lượt kiểm riêng. Các ảnh hiển thị nhiệt độ theo °C và hai chế độ `Temperature Effect` và `Temperature Conversion`. Phần `Temperature` chỉ hiện ô nhiệt độ, nên trường độ ẩm để trống.
- Từ lưới chính, công thức phù hợp là `deltaS = round(inputTimeS × max(temperatureC − 15, 0) / 360)`. Chiều `forecast` cộng `deltaS` vào thời gian nhập. Chiều `reverse` trừ `deltaS` khỏi thời gian nhập. Công thức khớp đến giây trên cả 108 lượt lưới chính và 12 lượt kiểm riêng.
- Tại 15°C, các mẫu đã xác minh cho chênh lệch 0 giây. Điểm 17°C đã có chênh lệch. Trong các cự ly 5K, 10K và HM, một hệ số theo nhiệt độ khớp cả ba cự ly và các mức thành tích đã lấy mẫu. Ví dụ HM 1:40:14 ở 32°C cho 1:44:58 ở chiều thuận và 1:35:30 ở chiều ngược. [Ảnh chiều thuận](grid-hm-v45-32c-forecast.png) · [Ảnh chiều ngược](grid-hm-v45-32c-reverse.png)
- Đây là công thức suy ra từ đầu ra làm tròn của VDOT O2. Hai chiều cùng tính tỷ lệ trên đầu vào của lượt đó, nên chạy nối tiếp hai chiều có thể cho thời gian khác điểm xuất phát. Miền đã đối chiếu là 15–35°C, cự ly 5K, 10K và HM, mức thành tích xấp xỉ VDOT 35–55. Dữ liệu này kiểm được cách máy tính hoạt động. Việc áp dụng cho người đã quen nóng cần bằng chứng riêng.
