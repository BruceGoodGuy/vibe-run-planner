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
