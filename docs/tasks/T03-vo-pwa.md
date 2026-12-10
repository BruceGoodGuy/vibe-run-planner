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
- `vite-plugin-pwa` (`injectManifest`), chiến lược cache theo `docs/PWA.md`, loại trừ `/api/auth/*`
- Layout gốc: `TabBar`, vùng an toàn, `100dvh`, banner offline, banner cập nhật (`registerType: prompt`)
- Màn hướng dẫn "Thêm vào MH chính" cho iOS Safari (hiện 1 lần, ẩn khi standalone); `beforeinstallprompt` cho Android/desktop
- `navigator.storage.persist()` khi khởi động

## Ngoài phạm vi
- Hàng đợi offline (T31), push (T30)

## Tiêu chí nghiệm thu
- [ ] Cả 7 test trong `docs/PWA.md` đều xanh (test 4 để `skip` có ghi chú, bật ở T31)
- [ ] App shell mở được khi offline trên profile iPhone
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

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
