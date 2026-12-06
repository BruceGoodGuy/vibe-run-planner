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
- [x] `pnpm install && pnpm check` xanh trên máy sạch
- [x] `pnpm dev` mở được trang trắng có chữ "Run Planner" và `/api/health` trả 200
- [x] Vi phạm quy tắc phụ thuộc (ví dụ domain import `db`) làm `pnpm check` đỏ
- [x] `./scripts/bootstrap.sh` chạy lại không lỗi sau khi có `package.json`
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- 1 unit test mẫu cho domain
- 1 test integration cho `/api/health`
- 1 e2e mở trang chủ trên cả 2 profile

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Câu hỏi và trả lời (2026-12-06)
1. `main` chưa có commit, chưa có remote → Penn: chấp nhận T01 dừng ở commit local, chưa push/PR. Claude tạo commit `chore: initial harness` (`ea3da9b`) trên `main` sau khi gitleaks quét sạch, set bit thực thi cho `scripts/*.sh`.
2. `.prettierignore` loại `docs/`, `CLAUDE.md`, `README.md`, `.claude/`, `.github/` → Penn: có.
3. Nguồn `version` của `/api/health` → Penn: Claude chọn best-practice. Quyết định: lấy `version` từ `apps/app/package.json`, nhúng lúc build (import JSON). Không cần binding hay secret, tất định trong test. T04 có thể nối thêm git SHA.
4. `Result<T, E>` đặt ở đâu → Penn: `packages/contracts` (adapters cũng dùng được).
5. Loại `design/` khỏi semgrep trong `security-scan.sh` và `.github/workflows/security.yml` → Penn: làm ngay trong T01.
6. dependency-cruiser bản mới đọc được TypeScript 6 → Penn: nâng lên.
7. Cài semgrep, osv-scanner trên máy → Penn: có.

### Tiến độ (2026-12-06)
- Template: `cloudflare/templates` SHA `9674298a122ac464f8d4d8d2b38c3491d6b35d18`, thư mục `vite-react-template`.
- Phiên bản: TypeScript 6.0.3 (typescript-eslint 8.74 chỉ hỗ trợ `<6.1`, nên không dùng TS 7), dependency-cruiser 18.9 (`depcruise --info` xác nhận TS 6.0.3 và `.ts` được hỗ trợ), ESLint 10, Vite 8, Vitest 4.1, wrangler 4.171, pnpm 12.15.
- `.dependency-cruiser.cjs`: ngoài các dòng đã duyệt, thêm `enhancedResolveOptions.exportsFields` để resolve package workspace qua `exports`. Đã thử: domain → db và web → worker làm `deps:check` đỏ.
- `.prettierignore` thêm `.mcp.json`, `.semgrep/`, `lefthook.yml` (file harness, không format lại).
- `pnpm check` xanh: 18 test (unit domain/contracts + integration `/api/health` trong workerd).
- Domain mẫu: `addDays(LocalDate, n)`; `Result`, `LocalDate` ở contracts.

### Đang vướng (chờ Penn)
- Smart App Control của Windows (`VerifiedAndReputablePolicyState = 1`) chặn các binary mới: workerd `1.20261201.1` (dùng cho `pnpm dev`, `wrangler types`, e2e), lefthook, semgrep, osv-scanner. workerd `1.20260815.1` (của vitest-pool-workers) thì chạy được.
- `@cloudflare/vitest-pool-workers` đã deprecated, đổi tên thành `@cloudflare/vitest-plugin`; đổi gói cần Penn duyệt.
- `worker-configuration.d.ts` tạm chép từ template (Env rỗng), sinh lại bằng `wrangler types` khi workerd chạy được.

Penn trả lời (2026-12-06):
- Device Guard → chuyển sang làm trong **WSL2 Ubuntu** (giống CI).
- Cho phép đổi `@cloudflare/vitest-pool-workers` sang `@cloudflare/vitest-plugin` ^1.10.3 và nâng Vitest lên ^5.1.

Penn đổi ý (2026-12-06): **không dùng WSL**. Cài tay không giúp được: osv-scanner cài bằng winget vẫn bị chặn, vì cả bốn binary đều không có chữ ký số và SAC không cho ngoại lệ theo từng file. Penn đã **tắt Smart App Control**; workerd 2026-12-01, lefthook 2.3.1, osv-scanner 2.7.1, semgrep 1.188.0 đều chạy được. Tiếp tục làm trên Windows.

### Việc còn lại (làm trên Windows)
1. `./scripts/bootstrap.sh`; cài thêm `semgrep` (pipx) và `osv-scanner`.
2. Đổi sang `@cloudflare/vitest-plugin` + Vitest 5 (sửa `apps/app/package.json`, `apps/app/vitest.config.ts`, `types` trong `apps/app/tsconfig.worker.json`).
3. `wrangler types` sinh lại `worker-configuration.d.ts`; nâng `compatibility_date` trong `wrangler.jsonc` theo workerd đã cài.
4. `pnpm exec lefthook install`; thử `pnpm dev` (trang "Run Planner", `/api/health` 200).
5. `pnpm test:e2e` cả 2 profile; `./scripts/bootstrap.sh` chạy lại không lỗi.
6. Bước 4–7 của `/task`: e2e-tester, security-scan, security-reviewer, code-reviewer, chuyển sang `review`. Chưa có remote nên dừng ở commit local (Penn đã chấp nhận).

Penn cũng duyệt: lấy template bằng `git clone` sparse, danh sách thư viện trong plan, build script `esbuild`/`workerd`, sửa `.dependency-cruiser.cjs` (regex zod cho pnpm, bỏ qua file test, exclude `design/`), format `playwright.config.ts`, `.gitignore`.

### Tiến độ trên Windows (2026-12-06)
- Đã chuyển sang `@cloudflare/vitest-plugin` ^1.10.3 + Vitest ^5.1.2; `compatibility_date` 2026-12-01; sinh lại `worker-configuration.d.ts` (`ff0bd12`).
- `pnpm dev`: trang "Run Planner" và `/api/health` 200. `pnpm test:e2e` 4/4. `bootstrap.sh` chạy lại 2 lần không lỗi. Lefthook đã cài.
- e2e-tester: đủ test; thêm đóng băng thời gian 17/12/2026 (`c2a9fae`).
- security-reviewer: ĐẠT, có 1 Medium trong phạm vi (hook gitleaks).

### Câu hỏi bảo mật và trả lời (2026-12-06)
1. `lefthook.yml`: hook gitleaks dạng `cmd && gitleaks || echo` luôn thoát 0 → Penn: sửa sang `if ...; then ...; else ...; fi`.
2. `scripts/security-scan.sh`: semgrep crash trên Windows (cp1252) → Penn: thêm `PYTHONUTF8=1`.
3. `pnpm-workspace.yaml`: thêm `minimumReleaseAge: 1440`, `blockExoticSubdeps: true`, `trustPolicy: no-downgrade` → Penn: OK.
4. 17 phát hiện semgrep trong `.github/` (action chưa ghim SHA, Dependabot thiếu `cooldown`, `deploy.yml` `workflow_run` có thể bị fork nhánh `main` kích hoạt) → Penn: để T04; ghi vào Ghi chú của T04.
- Claude tự làm trong phạm vi: ESLint thêm `no-eval` và chặn `dangerouslySetInnerHTML` dạng thuộc tính object.
5. `trustPolicy: no-downgrade` chặn `undici-types@6.21.0` (do `@types/node@22` kéo vào; cùng người phát hành với 6.19/6.20, các bản 6.x đều không có provenance; Claude đánh giá là báo nhầm) → Penn: thêm `trustPolicyExclude` cho đúng bản này.
6. semgrep đòi `minimumReleaseAge` ≥ 10080, nhưng lockfile có 55 gói mới hơn 7 ngày → Penn: giữ 1440 kèm `# nosemgrep`; T04 nâng lên 10080 (đã ghi vào Ghi chú T04).
- Đã kiểm: hook gitleaks chặn commit có key AWS giả (exit 1); ESLint bắt `eval`, `new Function`, `setTimeout('...')`, `createElement(..., { dangerouslySetInnerHTML })`.

### Hoàn tất (2026-12-06)
- code-reviewer: không có "Phải sửa". Đã làm gợi ý: ESLint domain chặn thêm `Date()`, `performance.now`, `globalThis.fetch`, `self.fetch`.
- Kiểm "máy sạch": clone mới vào thư mục tạm, `pnpm install && pnpm check` xanh (18 test, 0 vi phạm phụ thuộc).
- Để lại, chờ Penn quyết: `.dependency-cruiser.cjs` loại toàn bộ file test khỏi `domain-is-pure`, nên test của domain import `db`/`adapters` vẫn qua; comment "luật tất định cho test do ESLint lo" sai (ESLint bỏ qua `*.test.ts` của domain). File harness nên chưa sửa.
- Gợi ý cho task sau: tách `tsconfig` cho test worker (types của vitest-plugin), mở rộng glob unit test cho `*.test.tsx` ở T02, `requestId` trong log lỗi khi làm middleware.
- Chưa có remote nên dừng ở commit local, chưa push/PR (Penn đã chấp nhận).
- Remote `origin` = https://github.com/BruceGoodGuy/vibe-run-planner (public). Hook chặn Claude push thẳng `main`; Penn yêu cầu Claude làm giúp, nên `main` được tạo bằng GitHub API trỏ vào `ea3da9b` (commit đã có trên remote, không thêm code mới), rồi đặt làm nhánh mặc định. PR nháp: https://github.com/BruceGoodGuy/vibe-run-planner/pull/7
- CI lần đầu: job Security hỏng ở bước chuẩn bị vì `google/osv-scanner-action@v2` không tồn tại (lỗi có sẵn trong `.github/workflows/security.yml`) → ghi vào T04.
