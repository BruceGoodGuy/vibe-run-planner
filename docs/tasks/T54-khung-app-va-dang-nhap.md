# T54 · Khung app, đăng nhập và cài đặt bảo mật

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web, auth |
| Phụ thuộc | T53 |
| Nhãn | ui security |
| Màn hình mẫu | Figma A1, A2, U1, OPASS, ADELPASS, ACODES, ASESSION, W8, W9 |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Khung điều hướng mới và các màn tài khoản theo Figma.

## Phạm vi
- Thanh bên trên web, tab bar trên điện thoại, chuyển màn bằng View Transitions.
- Đăng nhập, mã khôi phục (một ô dán mã), Cài đặt: giao diện, passkey, phiên, nhật ký.

## Ngoài phạm vi
- Đổi engine, API, schema.
- Phần Figma có mà app chưa có: ẩn khỏi màn, xem Ghi chú của T52.
- Nút "Tạo tài khoản" (app một người dùng).
- Kết nối Garmin, intervals.icu, AI (T29).

## Tiêu chí nghiệm thu
- [ ] Mọi luồng đăng nhập và khôi phục hiện có vẫn chạy.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E đăng nhập, khôi phục, thu hồi phiên ở hai profile.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.

### Figma lệch với app, Claude chốt ngày 2026-12-12
- Mã khôi phục thật dài 44 ký tự; Figma vẽ ba ô 4 ký tự. Giữ một ô dán mã.
- Figma không có bản tối của màn đăng nhập. Thêm nhóm token `stage` để màn này luôn nền tối; chỉ dùng mã màu đã có trong bảng.
- Không hiện lời giới thiệu về việc app chưa làm (tự đẩy bài lên đồng hồ, tự gợi ý bài mỗi ngày).
- Ẩn Ngôn ngữ, Kết nối, Trợ lý AI, "Tạo tài khoản". Thẻ "Plan đang chạy" ở thanh bên làm cùng T55, khi có dữ liệu plan.
- Hộp xác nhận trên điện thoại đổi thành bảng hành động ở đáy màn (Figma ASKIP, ACODES). T53 làm hộp giữa màn vì khi đó chưa xem được ảnh.
