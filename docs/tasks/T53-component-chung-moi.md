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
- [x] Dùng được bằng bàn phím và trình đọc màn hình; vùng bấm từ 44 px.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Unit cho từng component; e2e `/dev/ui` kèm axe ở hai chế độ.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.

### Thông số đọc từ ảnh Figma (Claude, 2026-12-12)
- Nguồn: ảnh ODATE, OTIME, WDATE, WTIME, W2, T1, T3, S1, U1D và bộ thanh tab, thanh bên. Số đo lấy bằng mắt trên ảnh 1:1 nên có thể lệch vài px.
- OMIN và ASKIP chưa xem được ảnh vì Figma hết lượt gọi. OMIN làm theo mẫu OTIME (chip chọn nhanh, bánh xe, ô tóm tắt, nút chọn). ASKIP làm theo hộp xác nhận chuẩn. Soát lại khi có lượt.
- Figma gắn nhãn AI cạnh thời gian mục tiêu ở WTIME; app không làm theo, vì số do engine tính (DESIGN.md §2).

### Quyết định kỹ thuật (Codex, 2026-12-12)

- Sheet dùng Base UI Dialog và đổi vị trí ở 900 px. Chọn ngày trên web dùng popover và lưu ngay. Các sheet dùng bản nháp đến khi bấm nút Chọn. Nút Huỷ và Escape bỏ bản nháp.
- Lịch dùng locale Việt và tuần bắt đầu thứ Hai. Đọc và ghi chuỗi `YYYY-MM-DD` theo các trường ngày dân sự, dùng giữa trưa theo giờ địa phương cho ngày truyền vào DayPicker. Bánh xe chèn phút lẻ hiện tại vào danh sách và có trường nhập gốc khi mở bằng bàn phím.
- Lịch và bánh xe nạp động. Build mẫu với plugin service worker của app xác nhận cả hai chunk đi vào precache. CSS nằm trong bộ style của `packages/ui`.
- Bài kiểm CSP lấy `style-src 'self'` từ preview của bản build và áp lên HTML `/dev/ui`. CSS Vite được tải bằng link cùng origin với `?direct`, giữ nguyên JS của component. Bài test kiểm vi phạm CSP, thẻ `<style>`, và hai đường dẫn chunk trong precache của preview.
- `rest` trên `card` đạt 1,58:1 ở chế độ sáng và 2,19:1 ở chế độ tối. Dãy cột và chú giải có nhãn chữ. Bảng màu giữ theo T52.
- `security-reviewer` báo ĐẠT. Semgrep quét rule repo và không báo phát hiện.

### Lượt sửa sau review (Codex, 2026-12-12)

- `@ncdai/react-wheel-picker` 1.2.3 tính cột cao 282 px với `visibleCount=20` và hàng 44 px, lệch tâm 31 px khi khung cao 220 px. Ép cột về 220 px chỉ sửa tâm. Trên WebKit, cột giờ vẫn dồn số và cột phút vẫn lệch lớp hiển thị khi bỏ mask và overflow. Trên Chromium, phép chiếu 3D cho hai hàng ngoài ở khoảng ±80 px so với tâm. Dùng cột scroll-snap cao 220 px, hàng 44 px và giữ ngữ nghĩa spinbutton. Giữ khai báo thư viện và chunk tải động.
- Popover lịch rộng 340 px, dùng 15 px padding ngang và viền 1 px để đủ 308 px cho bảy cột ngày rộng 44 px.
- Giá trị mở cho trường trống dùng prop `initialValue`, mặc định `05:00` cho TimeField và `min` cho DurationField. Sheet và ConfirmDialog hỗ trợ mở từ code khi không có trigger.

### Review (Claude, 2026-12-12)
- Chụp màn thật ở hai chế độ, hai khổ máy; sheet, lịch, bánh xe, hộp xác nhận, thông báo khớp ảnh Figma đã có. OMIN và ASKIP chưa đối chiếu được.
- E2E cả bộ ở máy: 259 đạt, 3 trượt vì hết giờ trên iPhone. Chạy lại ba file đó trên cả T53 và bản T52 đã merge: cả hai cùng trượt một bài Crazy mode, hai bài kia đạt. Kết luận máy chậm, lấy CI làm chuẩn.
- `security-reviewer`: ĐẠT, hai phát hiện Low. `@ncdai/react-wheel-picker` không còn được import; gỡ gói phải hỏi Penn. Bài CSP chưa mở ConfirmDialog và DurationField; kiểm trên bản build khi màn thật dùng chúng (T55, T56).
