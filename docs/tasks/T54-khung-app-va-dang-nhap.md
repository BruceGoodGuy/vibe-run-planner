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
- [x] Mọi luồng đăng nhập và khôi phục hiện có vẫn chạy.
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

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

### Gỡ thư viện bánh xe chọn
Penn đồng ý gỡ `@ncdai/react-wheel-picker` ngày 2026-12-12 ("đồng ý gỡ, làm tiếp nhé"). Gói không còn được dùng từ T53, vì bánh xe đã thay bằng cột cuộn tự viết.

### Quyết định kỹ thuật (Codex, 2026-12-12)

- Một vùng điều hướng dùng cho thanh tab và thanh bên. Các màn toàn trang chỉ hiện vùng này từ 900 px. Mục chưa có dùng nhãn “Sắp có”; badge nhận số thật khi có dữ liệu.
- View Transitions dùng cho điều hướng trong app và nút Back của trình duyệt. Chỉ chụp màn đang rời để các nút trên màn mới dùng được ngay. Cập nhật trạng thái đi cùng route, cuộn lên đầu và chuyển focus vào tiêu đề. Điều hướng trực tiếp khi máy bật giảm chuyển động hoặc trình duyệt thiếu API.
- WebKit trên Windows chuyển màn trực tiếp vì tiến trình hiển thị có thể đóng khi API chụp khung hình sau lúc một tab khác đóng. Tái hiện được khi axe tạo và đóng tab phụ. Safari trên nền tảng Apple vẫn dùng View Transitions khi hỗ trợ.
- Đăng nhập, thiết lập và khôi phục dùng cùng khung hai cột trên web. Khôi phục dùng một ô nhập cho mã 44 ký tự và giữ widget Turnstile cùng các bước, thời hạn và API đã có.
- Cài đặt và Hôm nay cùng dùng cơ chế tạo `attemptId` mới khi mở Dữ liệu lập plan. Thay giao diện áp dụng ngay, giữ bảng mở để tiếp tục dùng phím mũi tên trong nhóm radio.
- Bộ mã vừa cấp chỉ nằm trong bộ nhớ của màn đến khi người dùng xác nhận đã lưu hoặc rời trang. Khi cấp thành công, cập nhật số mã từ kết quả cấp ngay để luôn hỏi xác nhận nếu người dùng yêu cầu thay bộ trước khi API trạng thái phản hồi.
- Đã đối chiếu ảnh sáng và tối ở WebKit 430 × 932 và Chromium 1440 × 900. Cài đặt chỉ hiện mục có dữ liệu. Giao diện desktop hiện thẳng trong trang và Turnstile có giao diện do Cloudflare cung cấp.
- CSS của đăng nhập và Cài đặt được nạp qua stylesheet chính để gallery chạy được với `style-src 'self'` và không cần Vite chèn thêm thẻ `<style>`.
- `security-reviewer` báo đạt sau bản sửa số mã. Gitleaks, OSV và Semgrep đạt.
- Tổng JS gzip ở `dist/client/assets` tăng từ 226.655 lên 244.194 byte. Chunk khởi động tăng từ 179.120 lên 196.665 byte. Đo cả hai bản bằng `node:zlib`.
- Lượt cuối `pnpm check` đạt (1.511 test và 13 golden). `pnpm test:e2e --workers=2` đạt 276 ca, 4 ca skip sẵn. Ca “dùng lại mốc có cờ và chọn mức mục tiêu” từng hết thời gian trên iPhone, đạt khi chạy riêng và ở lượt toàn bộ cuối.

### Sửa sau review ngày 2026-12-13

- Cài đặt tải lại trạng thái sau lỗi thao tác, trừ khi phiên hết hoặc người dùng huỷ passkey. Hộp xác nhận giữ thông báo lỗi. Nếu mất phản hồi POST tạo mã, app cảnh báo bộ cũ có thể đã hết hiệu lực. Nếu mã về sau khi rời màn, toast nhắc quay lại Cài đặt tạo lại.
- Chặn phản hồi `/me` cũ sau lần gọi mới hoặc sau khi đăng xuất. Thêm E2E ở hai profile cho 401 giữa thao tác, token Turnstile mới, passkey cuối, mất phản hồi POST, rời màn khi chờ mã và phản hồi `/me` đến muộn.
- Test Nhật ký xác định nút trong vùng Phiên đăng nhập. Test Crazy mode đợi tiêu đề nhận focus trước khi nhập ngày để tránh mất thao tác trên WebKit.
