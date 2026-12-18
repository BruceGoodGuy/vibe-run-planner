# T67 · Lịch sử chạy và chi tiết buổi chạy có biểu đồ, đường chạy

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | sync (FIT), activity, web/features/activity |
| Phụ thuộc | T62, T66 |
| Nhãn | ui security |
| Màn hình mẫu | — |
| Spec | §11 (đánh giá sau buổi chạy, chỉ hiển thị) |

## Mục tiêu
Penn (2026-12-18): "tôi muốn coi lịch sử chạy chi tiết như guồng, hr theo km, map, path".

## Phạm vi
- Màn **Lịch sử chạy**: danh sách buổi chạy (ngày, km, thời gian, pace TB, HR TB), mở được từ tab Chỉ số và từ Hôm nay.
- Màn **Chi tiết buổi**: biểu đồ theo km (pace, HR, guồng chân) từ `kmSplits` đã có; thời gian ở từng vùng tim (nếu có HR); lap/rep.
- **Đường chạy (path)**: đọc thêm `positionLat/positionLong` từ FIT, rút gọn còn tối đa 300 điểm, **cắt 200 m đầu và cuối** để không lộ vị trí nhà (privacy zone), lưu vào D1 (migration). Vẽ bằng SVG, không cần bản đồ nền.
- Nút xoá đường chạy của một buổi.

## Ngoài phạm vi
- **Bản đồ nền (tiles):** cần thư viện (MapLibre) và một nhà cung cấp tile có key hoặc hạn mức (OSM không cho app dùng nhiều). Chờ Penn chọn nhà cung cấp và duyệt cài thư viện.
- Đồng bộ lại toàn bộ lịch sử cũ để có đường chạy (chỉ buổi mới, hoặc nút "tải lại FIT").

## Tiêu chí nghiệm thu
- [x] Danh sách và chi tiết hiện đúng số từ dữ liệu đã lưu; biểu đồ có mô tả cho trình đọc màn hình.
- [x] Đường chạy đã cắt 200 m đầu và cuối; không lưu toạ độ gốc đầy đủ.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit: rút gọn đường chạy, cắt privacy zone, đọc toạ độ FIT (semicircle → độ).
- Tích hợp: API danh sách và chi tiết chỉ trả dữ liệu của chủ.
- E2E: danh sách → chi tiết, cả hai profile, axe.

## Ghi chú
_Agent điền khi làm._
- 2026-12-18, Penn: "nền trống được rồi... nhưng nên thể hiện chi tiết buổi chạy... visual nó lên." Đường chạy vẽ SVG trên nền trống, không bản đồ.
- Plan được duyệt theo lệnh thường trực của Penn (duyệt mọi plan, migration đã duyệt chung).
- Thiết kế chi tiết buổi: ô số có biểu tượng (km, thời gian, pace, HR, guồng); đường chạy tô màu theo pace, chấm đầu/cuối; cột pace từng km; đường HR và guồng theo km; thanh vùng tim khi có HR; thanh so sánh lap. Mỗi biểu đồ có bảng thay thế trong `div.sr-only`.
- Toạ độ: giải mã từ FIT lúc đồng bộ, cắt 200 m đầu và cuối, rút còn ≤ 300 điểm, làm tròn 4 chữ số thập phân (~11 m); không lưu toạ độ gốc. Buổi đồng bộ trước T67 không có đường chạy vì FIT chưa được giữ (chưa có R2).
- Làm xong: lịch sử chạy (mở từ Chỉ số), đường chạy tô màu theo pace, biểu đồ nhịp tim và guồng chân theo km, nút xoá đường chạy (xoá rồi thì đồng bộ lại không ghi lại).
- Chưa làm, để sau: thanh vùng tim và so sánh lap (cần chạy lại phân tích bằng FIT lúc đồng bộ; hiện FIT không được giữ vì chưa có R2). Lối vào từ màn Hôm nay.
- Sau security-reviewer: cắt theo quãng đường tính từ điểm đầu của buổi (file nhiều môn), bỏ thêm điểm trong bán kính 200 m quanh nơi xuất phát và về đích (đường chạy vòng); danh sách chỉ trả ≤ 30 điểm mỗi hình thu nhỏ.
- 2026-12-18, Penn duyệt riêng migration `0008_t67_route.sql` (thêm cột `activities.route_json`).
