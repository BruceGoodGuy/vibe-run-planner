# T50 · Cache trình duyệt cho file tĩnh

| | |
|---|---|
| Giai đoạn | M7 · Hoàn thiện |
| Module | apps/app (worker: middleware header), docs |
| Phụ thuộc | T03, T05 |
| Nhãn | `pwa` `security` |
| Màn hình mẫu | — |
| Spec | — (docs/PWA.md, docs/SECURITY.md) |

## Mục tiêu
Hiện mọi request đi qua Worker (`run_worker_first: true`) rồi `ASSETS.fetch`, nên file tĩnh chỉ có header mặc định của Workers Static Assets (`max-age=0, must-revalidate`): lần nào mở app trên iPhone cũng phải hỏi lại server cho từng file JS, CSS, font. Đặt `Cache-Control` theo loại file để file có hash trong tên được cache lâu, còn file cần cập nhật ngay (HTML, `sw.js`, manifest) luôn được kiểm lại. Penn duyệt plan ngày 2026-12-11.

## Phạm vi
- Hàm thuần chọn `Cache-Control` theo đường dẫn và response, gọi ở route `app.all('*')` (hoặc trong `securityHeaders`), chỉ áp cho request không phải `/api/*`:
  - `/assets/*` (Vite đã gắn hash vào tên), response 2xx và **không phải** `text/html`: `public, max-age=31536000, immutable`.
  - `/fonts/*`, `/pwa/*` (font, icon, ảnh splash), 2xx: `public, max-age=2592000` (30 ngày).
  - HTML (mọi response `text/html`, kể cả SPA fallback cho đường dẫn `/assets/...` không tồn tại), `/sw.js`, `/manifest.webmanifest`: `no-cache`.
  - Response không phải 2xx: `no-cache` (riêng 304 giữ nguyên header của ASSETS).
- `/api/*` giữ nguyên `no-store` mặc định; không đổi gì ở nhánh API.
- `docs/PWA.md` (bảng chiến lược) và `docs/SECURITY.md` (mục header): ghi bảng cache mới.

## Ngoài phạm vi
- Đổi chiến lược cache của service worker (`sw-core.ts`) hay danh sách precache.
- Cache ở edge (Cache API, `cf.cacheTtl`), đổi `wrangler.jsonc`.
- Đổi tên file trong `public/` để có hash.

## Tiêu chí nghiệm thu
- [ ] Bản build (e2e) trả đúng `Cache-Control`: một file JS trong `/assets/` → immutable 1 năm; một font và một icon → 30 ngày; `/`, một route SPA sâu, `/sw.js`, `/manifest.webmanifest` → `no-cache`.
- [ ] `/assets/khong-ton-tai.js` (SPA trả HTML) **không** được gắn `immutable`.
- [ ] Mọi `/api/*` vẫn `no-store`, kể cả 401/404/429 và response lỗi.
- [ ] Header bảo mật (CSP, HSTS, ...) vẫn có trên mọi response tĩnh như trước.
- [ ] Không đổi hành vi service worker: test `sw-core` và e2e PWA (offline, banner cập nhật) xanh.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test cho hàm chọn `Cache-Control`: đủ các nhánh trên, gồm HTML dưới `/assets/`, 404, 304, query string, `/api/*` không bị đụng.
- Unit test middleware/route với `ASSETS` giả: header bảo mật và header cache cùng có mặt.
- E2E (`e2e/security/headers.spec.ts` hoặc spec mới) trên bản build, cả hai profile.

## Ghi chú
_Agent điền khi làm._

- Quyết định khi tạo task (Penn duyệt 2026-12-11): xét `Content-Type` chứ không chỉ đường dẫn, vì SPA fallback trả `index.html` mã 200 cho `/assets/...` không tồn tại; `sw.js` dùng `no-cache` (trình duyệt đã bỏ qua HTTP cache khi kiểm cập nhật service worker). Giao Codex (gpt-6.2-sol, effort medium).
