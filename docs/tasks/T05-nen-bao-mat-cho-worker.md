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
- [ ] Mọi `/api/*` ngoài allowlist trả 401 khi không có phiên
- [ ] POST với Origin lạ trả 403
- [ ] Header đúng trên cả HTML và API
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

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
