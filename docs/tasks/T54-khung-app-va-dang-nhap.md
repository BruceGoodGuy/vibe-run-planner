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
