# T01 · Dựng monorepo và công cụ

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | repo |
| Phụ thuộc | — |
| Nhãn | — |
| Màn hình mẫu | — |
| Spec | ARCHITECTURE §2–3 |

## Mục tiêu
Có khung repo chạy được local và deploy được, đúng cấu trúc package và quy tắc phụ thuộc.

## Phạm vi
- Khởi tạo từ template `cloudflare/templates/vite-react-template` vào `apps/app`; đặt tên Worker là `run-planner` trong `wrangler.jsonc`
- pnpm workspaces với `packages/domain`, `contracts`, `db`, `adapters`, `ui`, `test-fixtures`; TypeScript strict, `tsconfig` dùng project references
- ESLint (flat config, có luật cấm `dangerouslySetInnerHTML`, cấm `Math.random`/`Date.now` trong `packages/domain`), Prettier
- Vitest + `@cloudflare/vitest-pool-workers`; Playwright với 2 profile theo `docs/TESTING.md` (dùng `playwright.config.ts` có sẵn ở gốc)
- `dependency-cruiser` dùng `.dependency-cruiser.cjs` có sẵn (kiểm `pnpm exec depcruise --info` thấy `.ts` được hỗ trợ; dependency-cruiser 16 chưa đọc TypeScript 6, nên chọn bản TypeScript nó hỗ trợ); lefthook (pre-commit: gitleaks + prettier; pre-push: `pnpm check:quick`)
- Script trong `package.json` gốc: `dev`, `build`, `check`, `check:quick`, `test`, `test:golden`, `test:e2e`, `typecheck`, `lint`, `deps:check`
- Loại `design/` khỏi ESLint, Prettier, TypeScript và dependency-cruiser (đây là màn mẫu để tham khảo, không phải code app)
- Endpoint `GET /api/health` trả `{ ok: true, version }`
- Chuyển `templates/dev.vars.example` thành `apps/app/.dev.vars.example`; dùng `playwright.config.ts`, `.dependency-cruiser.cjs`, `lefthook.yml` có sẵn ở gốc (sửa đường dẫn nếu cần, hỏi Penn vì đây là file harness)

## Ngoài phạm vi
- Giao diện thật, DB schema, auth

## Tiêu chí nghiệm thu
- [ ] `pnpm install && pnpm check` xanh trên máy sạch
- [ ] `pnpm dev` mở được trang trắng có chữ "Run Planner" và `/api/health` trả 200
- [ ] Vi phạm quy tắc phụ thuộc (ví dụ domain import `db`) làm `pnpm check` đỏ
- [ ] `./scripts/bootstrap.sh` chạy lại không lỗi sau khi có `package.json`
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- 1 unit test mẫu cho domain
- 1 test integration cho `/api/health`
- 1 e2e mở trang chủ trên cả 2 profile

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
