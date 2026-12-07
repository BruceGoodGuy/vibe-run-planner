# T05 · Nền bảo mật cho Worker

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | worker/middleware |
| Phụ thuộc | T01 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | SECURITY.md §1–2 |

## Mục tiêu
Mọi request đi qua các lớp bảo vệ mặc định trước khi có tính năng thật.

## Phạm vi
- Middleware `security-headers` đúng header trong `docs/SECURITY.md` §2 (cả cho static assets)
- Middleware `origin-check` cho mọi request khác GET
- Middleware `rate-limit` dùng binding Workers Rate Limiting, cấu hình theo route
- Middleware `require-session` mặc định chặn, có allowlist route công khai (tạm thời chỉ `/api/health`)
- Parse biến môi trường bằng Zod; log JSON có `requestId`, có hàm che giá trị nhạy cảm
- Endpoint test-only (chỉ khi `ENV=test`) để tạo dữ liệu cho e2e

## Ngoài phạm vi
- Passkey (T06)

## Tiêu chí nghiệm thu
- [x] Mọi `/api/*` ngoài allowlist trả 401 khi không có phiên (unit duyệt mọi route của app theo từng ENV + `e2e/security/auth.spec.ts`)
- [x] POST với Origin lạ trả 403 (Origin lạ, `null`, thiếu, khác scheme/cổng/subdomain)
- [x] Header đúng trên cả HTML và API (cả JS, CSS, font, route SPA, 401, 500; e2e trên bản build)
- [x] `pnpm check` và `pnpm test:e2e` xanh (199 unit/integration, e2e 80/80)
- [x] Qua `security-reviewer` (ĐẠT; Medium và Low đã sửa)

## Test bắt buộc
- `e2e/security/headers.spec.ts`, `e2e/security/auth.spec.ts`
- Unit test từng middleware

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Câu hỏi và trả lời (2026-12-07, Penn chấp nhận mọi đề xuất)
1. E2E bảo mật chạy trên bản build: thêm `webServer` thứ hai (`vite build && vite preview`, cổng riêng) chỉ cho `e2e/security/*`; e2e khác vẫn chạy `pnpm dev`.
2. Header cho static assets: `run_worker_first: true` + binding `ASSETS`, CSP định nghĩa một chỗ trong middleware (không dùng `_headers`).
3. Schema env Zod đặt ở `packages/contracts`.
4. Endpoint test-only: chỉ dựng khung `/api/__test__/ping` + guard theo `ENV`; T06/T08 thêm tạo phiên/dữ liệu.
5. Rate limit: hai binding `RATE_LIMIT_API` (100/60s) và `RATE_LIMIT_AUTH` (10/60s), `namespace_id` 1001/1002. "Sai 5 lần khoá 15 phút" cần trạng thái (D1/KV) → T07.
6. `ENV=test` cho Worker khi e2e: khối `env.test` trong `wrangler.jsonc` + `CLOUDFLARE_ENV=test`.
7. Bỏ `'unsafe-inline'` khỏi `style-src` ngay ở T05; nới lại ở T07 nếu Turnstile cần.
8. `Cache-Control: no-store` mặc định cho mọi `/api/*`.
- Gộp commit chuyển T04 sang `done` (nhánh `chore/T04-done`) vào PR này.

### Quyết định khi làm (2026-12-07)
- **CSP ở `vite dev`:** HTML dev đi qua Worker và có script inline (react-refresh) + `<style>` do Vite chèn, CSP chặt làm app không chạy. Chỉ nới `'unsafe-inline'` khi `import.meta.env.DEV` (Vite thay bằng `false` lúc build) **và** `ENV` khác `production`. Bundle Worker không minify nên vẫn còn nhánh dev (đã thành `dev = false`); không quét tĩnh được, CSP thật do `e2e/security/headers.spec.ts` kiểm trên bản build.
- **`ENV=test` trên máy local:** Wrangler đọc `.dev.vars.<env>` nếu có, không thì `.dev.vars` (ghi đè `vars` của `env.test`). Thêm `apps/app/.dev.vars.test.example` (chỉ `ENV=test`), `bootstrap.sh` tự sao; Penn đã tạo file trên máy. `.gitignore` cho phép `*.example`.
- **Bản build e2e** (`CLOUDFLARE_ENV=test`) ghi vào cùng `apps/app/dist`. Chặn lọt lên production: `assert-build-security.cjs` trong `check:build` (CI chạy ngay trước bước đưa lên, cùng job, không build lại); `env.test` tắt `workers_dev`/`preview_urls`, namespace rate limit riêng 9001/9002; khi `ENV=test` Worker từ chối host khác `localhost`/`*.test`.
- Integration test dùng `app.request(path, init, fakeEnv())` (`src/worker/testing/`, rule dependency-cruiser chỉ cho file test import) để không phụ thuộc `.dev.vars`. `health.test.ts` vẫn gọi Worker thật qua `cloudflare:workers`.
- `parseEnv` chạy ở đầu mỗi request (Workers không có bước khởi động có `env`); thiếu/sai thì 500 `misconfigured`, log chỉ tên biến.
- Không cài thư viện mới. `hono/csrf` không dùng vì chỉ kiểm request dạng form.

### Kết quả kiểm (2026-12-07)
- `pnpm check` xanh (199 unit/integration), `pnpm test:e2e` 80/80 (iphone-14-pro-max + desktop), `./scripts/security-scan.sh` sạch.
- security-reviewer: ĐẠT. Medium (bản build `ENV=test` trong `dist` có thể bị đưa lên tay) và 4 Low (CSP nới chỉ dựa vào cờ build; `/api` không dấu `/` thoát rate limit/no-store/log; thiếu IP; namespace dùng chung) đều đã sửa. Kiểm cookie phiên bằng Zod chuyển sang T06.
- code-reviewer: không có "Phải sửa". Đã sửa: gom mẹo `c.res = undefined` vào `setResponseHeaders` có comment; ghi bất biến của `AppEnv`; allowlist kỳ vọng viết cứng trong test; thêm `request-context.test.ts`, test `missing_client_ip`; `/api/auth` không dấu `/` dùng binding chặt; thông báo 429 dựng từ hằng; `PREVIEW_URL` sang `e2e/helpers/urls.ts`.
- Để sau: union `ApiErrorCode` (T06, khi client cần); comment trong `ci.yml`/`deploy.yml` chưa nhắc `assert-build-security.cjs` (sửa `.github/` cần Penn duyệt).
