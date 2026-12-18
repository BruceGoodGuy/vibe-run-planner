# PWA

Thiết bị chính là iPhone 14 Pro Max (viewport 430 × 932), mở app từ màn hình chính. Chrome Android và desktop là phụ.

## Yêu cầu

| Hạng mục | Yêu cầu | Task |
|---|---|---|
| Manifest | `name`, `short_name`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, `theme_color: #0038FF`, `background_color: #F6F8FB`, icon 192/512 và bản maskable, `lang: "vi"` | T03 |
| iOS | `apple-touch-icon` 180 px, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style: default`, splash screen cho 430 × 932 @3x | T03 |
| Viewport | `width=device-width, initial-scale=1, viewport-fit=cover`. Dùng `env(safe-area-inset-*)` cho thanh tab, thanh hành động và header dính. Chiều cao dùng `100dvh` | T03 |
| Service worker | Viết tay bằng Service Worker API chuẩn, không Workbox (Penn duyệt 2026-12-10): `apps/app/src/web/pwa/sw-core.ts`, plugin build `apps/app/build/service-worker.ts` sinh `/sw.js` và danh sách precache. Precache app shell vào cache có phiên bản, xoá bản cũ khi kích hoạt; điều hướng trả app shell; network-first cho `/api/today`, `/api/plans/active` (chỉ lưu khi server không gửi `no-store`; 401/403 hoặc đăng xuất thì xoá); stale-while-revalidate cho font và icon | T03 |
| Không bao giờ cache | `/api/auth/*`, `/api/account/*`, `/api/__test__/*` và mọi API ngoài danh sách trên; mọi response có `Set-Cookie` hoặc `no-store`; mọi request không phải GET hoặc khác origin | T03, T05 |
| Offline | Mở được app; xem bài hôm nay và plan 14 ngày từ IndexedDB; có banner "Đang offline, dữ liệu lúc HH:MM" | T03, T31 |
| Hàng đợi offline | Check-in RPE và ghi chú lưu vào IndexedDB, gửi lại khi có mạng hoặc khi mở app, có khoá chống gửi trùng (`Idempotency-Key`) | T31 |
| Cập nhật | `registerType: "prompt"`. Hiện "Có bản mới, cập nhật?"; không tự tải lại khi đang nhập form | T03 |
| Cài đặt | Android/desktop: dùng `beforeinstallprompt`. iOS Safari không có sự kiện này, nên hiện màn hướng dẫn "Chia sẻ → Thêm vào MH chính" một lần, ẩn khi đang chạy standalone | T03 |
| Web Push | VAPID, push không kèm nội dung: service worker hỏi `/api/push/message` rồi luôn hiện một thông báo (iOS thu hồi quyền nếu nhận push mà không hiện gì). Trên iPhone chỉ hoạt động khi đã thêm app vào màn hình chính (iOS 16.4 trở lên). Chỉ xin quyền khi người dùng bấm nút ở Cài đặt › Thông báo. Khoá tạo bằng `node scripts/generate-vapid-keys.mjs` | T30 |
| Badge | `navigator.setAppBadge(n)` cho số đề xuất chờ duyệt, nếu trình duyệt hỗ trợ: đặt khi tải hộp đề xuất và khi nhận push | T30 |

## Chiến lược cache HTTP (T50)

Worker đặt `Cache-Control` cho response từ ASSETS theo pathname, bỏ qua query string.

| Response | `Cache-Control` |
|---|---|
| File 2xx trong `/assets/` có hash của Vite, trừ HTML | `public, max-age=31536000, immutable` |
| File 2xx trong `/fonts/` và `/pwa/`, trừ HTML | `public, max-age=2592000` |
| HTML (gồm SPA fallback), `/sw.js`, `/manifest.webmanifest` và file tĩnh khác | `no-cache` |
| File tĩnh trả mã ngoài 2xx, trừ 304 | `no-cache` |
| ASSETS trả 304 | Bỏ `Cache-Control`: trình duyệt chép header của 304 đè lên bản đã cache (RFC 9111 §4.3.4), nên bỏ đi để giữ chính sách cũ |
| API | `no-store` theo middleware bảo mật |

Service worker tiếp tục dùng chiến lược Cache Storage ở bảng yêu cầu.

HTML đặt màu thanh trình duyệt theo nền sáng hoặc tối của app. Script `/theme-init.js` chạy trước CSS và được precache cùng app shell để áp dụng lựa chọn đã lưu khi mở offline.

## Giới hạn của iOS cần thiết kế quanh

- **Không có Background Sync:** hàng đợi offline gửi khi app mở hoặc khi có sự kiện `online`, không gửi ngầm.
- **Có thể bị xoá bộ nhớ:** iOS có thể xoá dữ liệu của web app ít dùng. Gọi `navigator.storage.persist()`, và coi IndexedDB là cache chứ không phải nguồn dữ liệu chính.
- **Dữ liệu tách biệt:** service worker và cookie của bản cài trên màn hình chính tách khỏi Safari. Vì vậy phải đăng nhập passkey lại một lần trong app đã cài.

## Test bắt buộc (Playwright, `e2e/pwa.spec.ts`)

1. `/manifest.webmanifest` hợp lệ: có các trường bắt buộc, icon tải được.
2. Service worker đăng ký và kích hoạt; precache có `index.html`.
3. `context.setOffline(true)`, tải lại: app shell hiện, bài hôm nay hiện từ cache, có banner offline.
4. Tạo check-in khi offline, bật mạng lại: request được gửi đúng một lần.
5. Request `/api/auth/*` không nằm trong Cache Storage.
6. Có bản service worker mới: hiện banner cập nhật, không tự reload.
7. Trên profile `iphone-14-pro-max`: thanh tab không bị che bởi vùng an toàn. Kiểm bằng `getComputedStyle` khi giả lập `env()`.

Lighthouse bản 12 trở đi đã bỏ nhóm kiểm tra PWA, nên kiểm PWA bằng chính các test trên.
