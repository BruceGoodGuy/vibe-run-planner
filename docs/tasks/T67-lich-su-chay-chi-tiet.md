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
- [ ] Danh sách và chi tiết hiện đúng số từ dữ liệu đã lưu; biểu đồ có bảng thay thế cho trình đọc màn hình.
- [ ] Đường chạy đã cắt 200 m đầu và cuối; không lưu toạ độ gốc đầy đủ.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit: rút gọn đường chạy, cắt privacy zone, đọc toạ độ FIT (semicircle → độ).
- Tích hợp: API danh sách và chi tiết chỉ trả dữ liệu của chủ.
- E2E: danh sách → chi tiết, cả hai profile, axe.

## Ghi chú
_Agent điền khi làm._
