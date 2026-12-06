# Màn hình mẫu

Đây là bản xuất của canvas thiết kế đã chốt. **Đây là nguồn sự thật cho bố cục, nội dung và màu sắc của từng màn hình.**

- `index.html`: mở bằng trình duyệt để xem tất cả màn hình.
- `screens/<Tên>.html`: từng màn hình, chạy được không cần build. Các màn tương tác (`MCheckin`, `MLogin`, `MPlanWizard`, `MReschedule`, `MWorkoutEdit`) vẫn bấm được nhờ `screens/dc-lite.js`.
- `screens/png/<Tên>.png`: ảnh chụp toàn trang để Claude xem nhanh.

## Cách dùng khi code

1. Đọc file HTML của màn hình trong task để lấy cấu trúc, nội dung chữ, thứ tự phần tử và giá trị style.
2. Xem ảnh PNG để nắm tổng thể.
3. **Dựng lại bằng React và component trong `packages/ui`**, không copy nguyên HTML hay inline style. Mỗi style lặp lại phải thành token hoặc component.
4. Nếu bản mẫu khác `docs/DESIGN.md` (một số style sinh bằng script trong màn tương tác còn bo góc 10–12 px hoặc viền đen), **làm theo `docs/DESIGN.md`**.
5. Số liệu trong màn mẫu là dữ liệu mẫu. Code thật lấy số từ API và engine, không hard-code.

Canvas gốc (cần đăng nhập claude.ai): https://claude.ai/artifact/7hwvJ92y2cBZAoKJTfe2au
