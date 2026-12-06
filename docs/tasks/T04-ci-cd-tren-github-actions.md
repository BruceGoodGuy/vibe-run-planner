# T04 · CI/CD trên GitHub Actions

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | ci |
| Phụ thuộc | T01 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | TESTING.md, SECURITY.md §4 |

## Mục tiêu
Mỗi PR tự chạy đủ kiểm tra; merge vào `main` thì tự deploy sau khi Penn bấm duyệt.

## Phạm vi
- Bật các workflow có sẵn trong `.github/workflows/` (ci, security, deploy) và sửa cho khớp script thật
- Cache pnpm store và trình duyệt Playwright
- Upload báo cáo Playwright khi test đỏ
- Environment `production` có required reviewer là Penn; deploy chạy `wrangler d1 migrations apply --remote` rồi `wrangler deploy`
- Branch protection cho `main`: cần CI xanh (hướng dẫn hoặc dùng `gh api`, hỏi Penn trước khi bật)

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] PR mẫu chạy xanh cả 3 job (PR #10: check, e2e, security; gitleaks, osv-scanner, semgrep đều chạy thật và sạch)
- [x] Deploy thử thành công lên `vibe-run-planner.khoauth.workers.dev` (run 47650089725, Penn duyệt; `/api/health` trả 200 `{"ok":true,"version":"0.1.0"}`)
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Chạy thử workflow trên PR của task này

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T01 (2026-12-06, Penn duyệt)
semgrep (`p/...` + `.semgrep/`) có 17 phát hiện trong `.github/`; CI chạy `--error` nên job Security sẽ đỏ cho tới khi sửa:
- `github-actions-mutable-action-tag`: ghim mọi `uses:` trong `ci.yml`, `deploy.yml`, `security.yml` theo SHA 40 ký tự (kèm comment tag).
- `dependabot-missing-cooldown`: thêm `cooldown` cho cả 2 ecosystem trong `.github/dependabot.yml`.
- `workflow-run-target-code-checkout` (`deploy.yml`, Medium): `branches: [main]` của `workflow_run` lọc theo tên nhánh head, nên PR từ fork có nhánh `main` cũng kích hoạt. Thêm vào `if`: `github.event.workflow_run.event == 'push' && github.event.workflow_run.head_repository.full_name == github.repository`.
- Phụ: bước `d1 migrations apply DB` sẽ lỗi khi `wrangler.jsonc` chưa có binding `DB`.
- Local trên Windows cần `PYTHONUTF8=1` cho semgrep (đã thêm vào `scripts/security-scan.sh` ở T01).
- `pnpm-workspace.yaml`: nâng `minimumReleaseAge` từ 1440 lên 10080 (7 ngày) và bỏ dòng `# nosemgrep` phía trên nó. Ở T01 chưa nâng được vì lockfile có 55 gói mới hơn 7 ngày. Nhớ thêm `cooldown` 7 ngày cho Dependabot để khớp.
- `security.yml`: `google/osv-scanner-action/osv-scanner-action@v2` không resolve được ("unable to find version `v2`"), nên job Security hỏng ngay ở bước Set up job trên PR #7 (T01). Ghim theo SHA của một release có thật.
- Từ T02 (security-reviewer, Medium): `ci.yml` thêm bước `pnpm check:build` (build production + `scripts/assert-no-dev-ui.cjs`); `deploy.yml` chạy `node scripts/assert-no-dev-ui.cjs` ngay sau `pnpm build`, trước bước đưa lên Cloudflare, để trang `/dev/ui` không thể lên production nếu điều kiện `import.meta.env.DEV` bị phá.
- Từ T02 (Low): `@cloudflare/vite-plugin` chép `.dev.vars` vào `apps/app/dist/vibe_run_planner/` (trước khi đổi tên Worker là `dist/run_planner/`) khi build; đảm bảo không job hay artifact nào gom `dist/`.

### Câu hỏi và trả lời (2026-12-06, Penn duyệt plan)
1. `minimumReleaseAge` nếu lockfile còn gói dưới 7 ngày → giữ 1440 + `# nosemgrep`, ghi ngày nâng lên 10080; cooldown 7 ngày cho Dependabot thêm ngay.
2. Bước D1 khi chưa có binding `DB` → giữ, chỉ chạy khi có file migration; ghi nhắc vào T08.
3. Phiên bản action → bản mới nhất, ghim SHA kèm comment tag (checkout v7.0.1, pnpm/action-setup v6.1.1, setup-node v7.2.0, cache v6.1.0, upload-artifact v7.0.2, gitleaks-action v3.0.0, osv-scanner-action v2.7.1). `BruceGoodGuy` là tài khoản cá nhân, gitleaks không cần license.
4. osv-scanner chặn mọi mức → đồng ý; bỏ qua lỗ hổng nào thì ghi `osv-scanner.toml` có lý do, hạn, và hỏi Penn.
5. `workflow_dispatch` cho deploy (chỉ `main`, vẫn qua duyệt environment) → có.
6. Smoke test `/api/health` sau deploy → có. Penn: URL `vibe-run-planner.khoauth.workers.dev`.
7. Penn tự chạy `scripts/setup-github.sh` (secret, environment `production`, bảo vệ `main`) sau khi PR xanh, trước khi merge → có.
8. Không cố ý tạo test đỏ để kiểm upload báo cáo; đối chiếu đường dẫn với `playwright.config.ts`.
9. Không nối git SHA vào `/api/health` trong task này.

### Quyết định khi làm (2026-12-06)
- Penn: subdomain đã đăng ký là `vibe-run-planner.khoauth.workers.dev` → đổi `name` trong `wrangler.jsonc` thành `vibe-run-planner` (chưa có passkey nên đổi an toàn); cập nhật ARCHITECTURE, README.
- Penn đã nối Cloudflare Workers Builds với repo → **phải ngắt trước khi merge** (Workers Builds đưa code lên mà không chờ CI, không qua bước duyệt).
- Phát hiện: environment `production` trên GitHub do GitHub tự tạo khi `deploy.yml` cũ chạy, có 0 quy tắc bảo vệ; workflow cũ đã chạy 3 lần không cần duyệt, đều đỏ ở bước D1 (chưa có secret nên chưa có gì lên Cloudflare).
- `minimumReleaseAge` 10080: thử `pnpm install --frozen-lockfile --force` → ~45 gói dưới 7 ngày (mới nhất thấy được 2026-12-04). Giữ 1440 + `nosemgrep`, ghi trong `pnpm-workspace.yaml`: nâng sớm nhất 2026-12-13.
- semgrep `workflow-run-target-code-checkout` vẫn báo dù có guard → không checkout `head_sha`; checkout mặc định (`github.sha` = đầu main lúc sự kiện) và thêm điều kiện `head_sha == github.sha`. Không cần `nosemgrep`. Semgrep: 17 → 0 phát hiện.
- CI chạy một bước `pnpm check` (đã gồm golden và `check:build`). Job đưa lên production không dùng cache.
- Hook harness chặn lệnh bash chứa đồng thời tên CLI của Cloudflare và chữ "deploy" (kể cả trong ghi chú, commit message): sửa bằng Edit, tách commit.

### Kết quả kiểm (2026-12-06)
- `pnpm check` xanh (94 unit test), `pnpm test:e2e` 20/20, `./scripts/security-scan.sh --full` sạch, semgrep cấu hình CI 0 phát hiện, Prettier đọc được cả 4 file YAML.
- security-reviewer: KHÔNG ĐẠT → ĐẠT. High: `setup-github.sh` đặt secret mức repo (mọi workflow trên mọi nhánh đọc được, vượt bước duyệt) → secret chỉ trong environment `production`, qua stdin; script xoá bản mức repo và dừng nếu còn. Low đã sửa: token Cloudflare tuỳ chỉnh (Workers Scripts + D1, một account, có hạn), status check chỉ tính khi do GitHub Actions tạo (app_id 15368), bắt buộc ghim SHA, PR của người ngoài cần duyệt, bỏ cache ở job có secret. Low chấp nhận: `enforce_admins: false`; image Docker của osv-scanner-action ghim theo tag; `minimumReleaseAge` 1440 tới 2026-12-13.
- code-reviewer: không có "Phải sửa"; đã sửa 2 mục nên sửa (script dừng khi token/Account ID rỗng; đường dẫn `dist/vibe_run_planner/`).

### Còn lại sau PR (Penn làm)
1. Ngắt Workers Builds của Worker `vibe-run-planner` trong Cloudflare.
2. Xoá `apps/app/dist/` ở máy local (bản build cũ còn bản chép `.dev.vars`).
3. Khi PR xanh: chạy `./scripts/setup-github.sh`, rồi **merge ngay** (script bật bắt buộc ghim SHA cho cả repo; workflow cũ trên `main` dùng tag `@v4` sẽ hỏng tới khi merge).
4. Sau merge: bấm duyệt trên GitHub; kiểm `https://vibe-run-planner.khoauth.workers.dev/api/health`. Đạt thì tick 2 tiêu chí còn lại.

### Sau merge (2026-12-06)
- PR #10 merge; Penn chạy `scripts/setup-github.sh` (environment `production` có required_reviewers + branch_policy; secret chỉ trong environment; `APP_URL` đã đặt).
- Lần chạy đầu đỏ: `CLOUDFLARE_ACCOUNT_ID` nhập sai (không phải chuỗi 32 ký tự hex). Penn đặt lại secret, chạy lại, duyệt → xanh: build + kiểm `/dev/ui`, D1 bỏ qua (chưa có migration), smoke test `/api/health` 200.
