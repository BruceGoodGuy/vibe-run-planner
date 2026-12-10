# T03 · Vỏ PWA

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | web/pwa |
| Phụ thuộc | T02 |
| Nhãn | `pwa` |
| Màn hình mẫu | MToday (khung) |
| Spec | PWA.md |

## Mục tiêu
App cài được lên màn hình chính iPhone, mở offline được, có cơ chế cập nhật an toàn.

## Phạm vi
- Manifest, icon (tạo từ một SVG nguồn bằng `@vite-pwa/assets-generator`), apple-touch-icon, splash 430 × 932 @3x
- Service worker viết tay (thay `vite-plugin-pwa`, Penn duyệt 2026-12-10), chiến lược cache theo `docs/PWA.md`, loại trừ `/api/auth/*`
- Layout gốc: `TabBar`, vùng an toàn, `100dvh`, banner offline, banner cập nhật (`registerType: prompt`)
- Màn hướng dẫn "Thêm vào MH chính" cho iOS Safari (hiện 1 lần, ẩn khi standalone); `beforeinstallprompt` cho Android/desktop
- `navigator.storage.persist()` khi khởi động

## Ngoài phạm vi
- Hàng đợi offline (T31), push (T30)

## Tiêu chí nghiệm thu
- [ ] Cả 7 test trong `docs/PWA.md` đều xanh (test 4 để `skip` có ghi chú, bật ở T31)
- [ ] App shell mở được khi offline trên profile iPhone
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- `e2e/pwa.spec.ts` theo `docs/PWA.md`

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T06 (2026-12-08)
- Service worker không được cache `/api/auth/*`, `/api/account/*` và `/api/__test__/*`: các route này đặt hoặc đọc cookie phiên và trả dữ liệu tài khoản (SECURITY §3 mục 8).
- Màn đăng nhập (`LoginScreen`) phải hiện được khi offline nhưng nút passkey cần mạng: báo lỗi bằng `role="alert"` như khi passkey bị huỷ.

### Penn duyệt lượt 1 ngày 2026-12-10

- Plan: `docs/tasks/T03/plan.md` (Codex lập 2026-12-09). Penn: "Tôi đồng ý hết các đề xuất".
- Luật 3: Penn cho phép cài `vite-plugin-pwa` và `@vite-pwa/assets-generator` (devDependencies), cùng Workbox mà plugin kéo theo. Cần thư viện khác thì hỏi lại.
- Q1 cache Hôm nay: chỉ kiểm bằng fixture. Bật cache dữ liệu thật ở T25/T26/T31.
- Q2 tab chưa có màn: hiện trạng thái "chưa khả dụng", không ẩn tab.
- Kiểm trên iPhone thật: Penn tự cài PWA khi có bản chạy và báo kết quả. Việc này không chặn PR nháp.

### Thực hiện lượt 1 ngày 2026-12-10

- Đã thêm manifest, icon thường/maskable, apple-touch-icon và splash iPhone 14 Pro Max từ một SVG. Tạo lại ảnh bằng `pnpm --filter @run-planner/app pwa:assets`.
- Khung Hôm nay dùng `TabBar`: ở đáy trên điện thoại, ở cạnh trái trên desktop. Plan, Chỉ số và Đề xuất hiện trạng thái chưa khả dụng. Cài đặt dẫn tới màn bảo mật hiện có.
- Đã kiểm hướng dẫn cài iOS, luồng `beforeinstallprompt` bằng sự kiện giả và thông báo mất mạng khi màn đăng nhập đang mở. T31 sở hữu test hàng đợi check-in.
- `pnpm check` đạt 659 test. `pnpm test:e2e` đạt 139 test, gồm 14 ca PWA trên hai profile. Ca passkey ảo chỉ chạy trên Chromium theo cấu hình sẵn có. Tiêu chí manifest và vùng an toàn đạt.
- UI review đạt ở 430 × 932, 375 × 812 và 1280 × 900. Axe sạch ở cả 12 trạng thái soát. Ảnh đối chiếu lưu cục bộ trong `coverage/t03-ui/`.
- Security review đạt. E2E bảo mật, Gitleaks và Semgrep trên phần thay đổi đều xanh. OSV quét trực tiếp lockfile, không có phát hiện mới ngoài ngoại lệ esbuild đã duyệt ở T08.
- `@vite-pwa/assets-generator` 2.0.0 (MIT) cài được theo policy hiện có. `vite-plugin-pwa` 2.0.0 tương thích Vite 8, nhưng `workbox-build` 7.4.1 kéo `@trickfilm400/rollup-plugin-off-main-thread` 3.0.0-pre1 và pnpm báo hạ cấp mức tin cậy. Auto-review từ chối lệnh cài trực tiếp các module Workbox vì cần duyệt riêng.
- **CHỜ PENN:** Penn có duyệt dùng Service Worker API chuẩn để hoàn tất mở lại offline, cache fixture Hôm nay và luồng cập nhật có xác nhận trong T03 khi Workbox đang bị trust policy chặn không?
