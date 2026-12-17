# T22 · Check-in sau buổi chạy

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | analysis |
| Phụ thuộc | T21 |
| Nhãn | — |
| Màn hình mẫu | [`MCheckin`](../../design/screens/MCheckin.html) |
| Spec | spec §11.2 |

## Mục tiêu
Ghi RPE, đau, giày, ghi chú trong 10 giây.

## Phạm vi
- Màn `MCheckin`; RPE không chọn sẵn; đọc RPE từ FIT nếu có
- Đau 2 buổi liên tiếp thì tạo đề xuất bỏ bài nặng
- Cảnh báo giày theo km của đôi đã chọn

## Ngoài phạm vi
- Hàng đợi offline (T31)

## Tiêu chí nghiệm thu
- [ ] Lưu check-in thì tải buổi tập được tính lại
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E trên iPhone

## Ghi chú
### Penn duyệt lượt 1 ngày 2026-12-17
Duyệt toàn bộ plan theo đề xuất, kèm migration thêm cột nullable `shoes.replace_at_m`.
1. RPE: nút 1–10 như màn mẫu; API nhận 0–10.
2. Đọc RPE từ FIT: tách task riêng (chưa xác minh tên trường trong SDK; giải mã FIT chưa chạy khi chưa lên Workers Paid). T22 chỉ để sẵn chỗ hiển thị.
3. Đau: chỉ chip vị trí, không chấm điểm. Quy tắc app: cùng một vị trí đau ở 2 buổi chạy liền nhau (theo `start_at`) thì tạo đề xuất. Ngưỡng ≥ 3/10 của spec §5 để T25.
4. Giày: mốc thay mặc định 700 km (quy tắc app), sửa được từng đôi; cảnh báo khi còn dưới 100 km; sheet "Thêm giày" tối thiểu trong màn check-in.
5. Điểm vào: `GET /api/checkins/pending` (buổi chạy 7 ngày gần nhất chưa check-in) và thẻ "Chờ check-in" tạm trên màn Hôm nay; T25 làm lại.
6. Đề xuất đau: đổi bài nặng đầu tiên trong 7 ngày tới thành chạy nhẹ (E), giữ ngày, thời lượng không dài hơn bài gốc (theo màn mẫu, không theo "nghỉ" của spec §5). T22 chỉ dựng phần tạo đề xuất; hộp thư và nút áp dụng để T28.
7. Đau trên 3 ngày: câu khuyên tĩnh; phần tính để T25.
8. Bỏ `legs_feel` khỏi T22.
