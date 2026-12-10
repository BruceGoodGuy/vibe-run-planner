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
- [x] Cả 7 test trong `docs/PWA.md` đều xanh (test 4 để `skip` có ghi chú, bật ở T31)
- [x] App shell mở được khi offline trên profile iPhone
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
- ~~CHỜ PENN: dùng Service Worker API chuẩn thay Workbox?~~ Đã trả lời bên dưới.

### Penn duyệt service worker viết tay ngày 2026-12-10

- Penn: "đồng ý cả 3" (Claude đề xuất khi review PR #21: viết tay bằng Service Worker API chuẩn, không cài `vite-plugin-pwa`/Workbox, không nới trust policy của pnpm). Không thêm thư viện nào.
- Claude làm tiếp T03 (Codex dừng ở lượt 1).

### Thực hiện lượt 2 ngày 2026-12-10 (Claude)

- `apps/app/src/web/pwa/sw-core.ts`: lõi có unit test (17 ca, chạy trong workerd). `sw.ts` chỉ nối sự kiện. Plugin `apps/app/build/service-worker.ts` build `/sw.js`, sinh danh sách precache và phiên bản (SHA-256 của bản build), báo lỗi build nếu `sw.js` import chunk khác.
- Chiến lược: precache app shell (`index.html` lưu dưới khoá `/` để tránh chuyển hướng), cache có phiên bản, xoá bản cũ khi kích hoạt. Điều hướng trả app shell. `/api/today`, `/api/plans/active` network-first, chỉ lưu khi server không gửi `no-store` (mặc định của `/api/*`, nên T03 chưa lưu dữ liệu thật nào; T25/T26/T31 bật bằng header). 401/403 hoặc đăng xuất thì xoá cache dữ liệu. Font và icon stale-while-revalidate. Mọi API khác, request khác GET hay khác origin đi thẳng ra mạng.
- Không `skipWaiting` khi cài, không `clients.claim()`. Banner "Có bản mới, cập nhật?" có nút Cập nhật và Để sau; chỉ reload sau khi bấm Cập nhật.
- Mở app khi offline (`/api/account/me` lỗi mạng) hiện khung Hôm nay với banner offline thay vì màn đăng nhập; có mạng lại thì tự hỏi lại phiên.
- Banner offline vẫn là "Đang offline.": chưa có dữ liệu cache để ghi giờ. Thêm "dữ liệu lúc HH:MM" ở T31 (đọc header `Date` của response đã lưu).
- Sửa theo review PR #21: vùng offline luôn có `role="status"`; "Chưa khả dụng" của tab không còn `aria-hidden` (tên đọc là "Plan Chưa khả dụng"); thêm ca gợi ý iOS không bấm Đã hiểu; comment cho `--app-safe-area-bottom`; `e2e/auth.spec.ts` lọc vùng status theo câu.
- E2E: ca 2, 3, 5, 6 của docs/PWA.md, thêm ca Để sau; ca 4 `test.skip` cho T31. Giới hạn môi trường test: Playwright WebKit không chặn được request đi qua service worker, nên `signInForTest` (gắn cookie bằng `context.route`) không giữ phiên sau khi trang do SW điều khiển. Ca 3 kiểm lời chào sau khi có mạng lại chỉ trên Chromium; ca 5 kiểm theo đường dẫn nên chạy cả hai.
- `docs/PWA.md`: sửa dòng Service worker và Không bao giờ cache cho khớp cách làm mới.


### Soát và kết quả cuối lượt 2 ngày 2026-12-10

- security-reviewer: ĐẠT. Đã sửa hai điểm Trung bình: `/api/account/me` trả 401/403 thì xoá cache dữ liệu offline; đăng xuất chỉ coi là xong khi máy chủ xác nhận (mất mạng thì báo "Cần kết nối mạng để đăng xuất."). Sửa thêm: bỏ cache khi có query, phiên bản SW băm cả nguồn header bảo mật, lọc file ẩn mọi cấp.
- code-reviewer: đã sửa mục Phải sửa (commit Ghi chú) và ba mục Nên sửa: khung offline tự thử lại (quay lại màn hình, hẹn giờ 5 s/15 s/60 s, nút Thử lại, chữ "Chưa kết nối được máy chủ"); hook bắt bản mới đang cài dở; ca 3 kiểm rõ nhánh WebKit. Khung offline không dựng màn Cài đặt; câu banner bản mới là vùng status.
- Rủi ro chấp nhận, chuyển cho T25/T31 khi bật cache dữ liệu thật: (1) một request dữ liệu đang chờ mạng có thể ghi lại cache sau khi đăng xuất vừa xoá; (2) khung offline không kiểm phiên, nên cần hạn dùng cho cache dữ liệu; (3) shell cũ bị xoá khi bản mới kích hoạt, khi tách chunk cần giữ thêm một phiên bản.
- Merge `origin/main` sau khi PR #20 (T37) vào main. `pnpm check` 682 test qua (1 skip: ca tên file có xuống dòng không tạo được trên Windows). `pnpm test:e2e` 159 qua, 3 skip (test 4 cho T31 ở hai profile, passkey chỉ Chromium).
- TASKS: T03 sang `review`. Dọn tracker: T13 (PR #13), T36 (PR #18), T37 (PR #20) đã merge nên chuyển `done`.
