# T03 · Vỏ PWA

## Hiểu task

Dựng vỏ ứng dụng cài được lên iPhone, mở được khi offline và chỉ tải lại để cập nhật sau khi người dùng đồng ý. T03 cung cấp khung MToday và luồng cài đặt; màn Hôm nay đầy đủ thuộc T25, hàng đợi offline thuộc T31.

## File sẽ tạo hoặc sửa

- `apps/app/vite.config.ts`, manifest và phần khai báo dependency sau duyệt — bật Workbox qua `vite-plugin-pwa` theo chế độ `injectManifest`.
- `apps/app/index.html`, `apps/app/public/` — thêm manifest, SVG nguồn, icon thường và maskable, apple-touch-icon, splash iPhone 430 × 932 @3x. Tạo ảnh từ SVG nguồn và kiểm dung lượng.
- `apps/app/src/web/pwa/` — worker precache app shell, màn hình offline, trạng thái đăng ký/cài đặt và banner cập nhật bằng nút xác nhận.
- `apps/app/src/web/app/App.tsx`, `main.tsx`, `styles.css`, `features/auth/LoginScreen.tsx` — dùng lại `TabBar`, vùng an toàn, `100dvh`, gợi ý iOS một lần và báo lỗi passkey offline với `role="alert"`.
- `e2e/pwa.spec.ts` — kiểm vỏ trên build preview, có profile iPhone và desktop.

## Test

- Theo `docs/PWA.md`: manifest/icon, worker kích hoạt, mở lại ngoại tuyến, banner và cập nhật có xác nhận, vùng an toàn và axe. Ca hàng đợi đã được chính task dành cho T31.
- Kiểm auth/account/test-only, non-GET và response đặt cookie không vào cache. Kiểm allowlist `/api/today` và `/api/plans/active` với dữ liệu giả nếu hợp đồng cache được duyệt.
- Dùng iPhone thật để xác minh Thêm vào màn hình chính, splash, standalone và mở lại offline. Chạy `pnpm check`, `pnpm test:e2e`, UI review và security review.

## Rủi ro và điểm chưa rõ

- Hiện route dữ liệu và quy tắc cache theo tài khoản/đăng xuất chưa hoàn chỉnh. Precache chỉ tài nguyên công khai và navigation same-origin ngoài API. Tách kiểm chiến lược cache trên fixture khỏi việc bật cache dữ liệu thật.
- Worker không nên dựa vào việc đọc `Set-Cookie` vì Fetch có thể lọc header này. Cache API cần route trong allowlist, tín hiệu cho phép quan sát được từ server, response đọc được và tôn trọng `no-store`.
- Safari có thể thu hồi bộ nhớ. Gọi `navigator.storage.persist()` nếu hỗ trợ; trải nghiệm vẫn cần xử lý khi cache đã mất.
- Dùng mẫu MToday cho khung. Các đích tab phụ thuộc màn tương lai cần hành vi rõ trên cả hai profile.

## Cần Penn cho phép

- Cài `vite-plugin-pwa`, `@vite-pwa/assets-generator` và các module Workbox import trực tiếp nếu cần. Kiểm phiên bản và license trước khi cài. Nếu phát sinh đổi CSP cho worker, xin duyệt thay đổi cụ thể.

## Câu hỏi cho Penn

1. Xử lý yêu cầu cache Hôm nay khi API thật chưa có thế nào? **Mặc định:** kiểm app shell và màn đăng nhập ngay; kiểm cache API trên fixture giả, chỉ bật lưu dữ liệu thật khi T25/T26/T31 chốt hợp đồng cache và đăng xuất.
2. Các tab chưa có màn nên thể hiện thế nào? **Mặc định:** dùng TabBar cho đích đang có, thể hiện đích tương lai chưa khả dụng.
3. Duyệt nhóm dependency và một lượt xác minh trên iPhone thật chứ? **Mặc định:** dùng bộ plugin theo PWA spec và kiểm cài, mở offline, cập nhật.
