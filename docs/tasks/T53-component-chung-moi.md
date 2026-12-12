# T53 · Component chung theo Figma

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | ui |
| Phụ thuộc | T52 |
| Nhãn | ui |
| Màn hình mẫu | Figma OMIN, ODATE, OTIME, ASKIP, WDATE, WTIME |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Có đủ component dùng chung để dựng các màn mới trên điện thoại và web.

## Phạm vi
- Nút, thẻ, nhóm danh sách, ô nhập, chip, nhãn nguồn số liệu theo hình dạng mới.
- Sheet (điện thoại), drawer và popover (web), hộp xác nhận, toast có Hoàn tác.
- Chọn ngày, chọn giờ (có cách nhập thay thế cho trình đọc màn hình), bộ tăng giảm, công tắc.
- Biểu đồ cột, thanh, đường bằng SVG; chạy lên khi mở, tắt khi máy bật giảm chuyển động.
- Trang `/dev/ui` có đủ component ở hai chế độ.

## Ngoài phạm vi
- Đổi engine, API, schema.
- Phần Figma có mà app chưa có: ẩn khỏi màn, xem Ghi chú của T52.

## Tiêu chí nghiệm thu
- [ ] Dùng được bằng bàn phím và trình đọc màn hình; vùng bấm từ 44 px.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit cho từng component; e2e `/dev/ui` kèm axe ở hai chế độ.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.
