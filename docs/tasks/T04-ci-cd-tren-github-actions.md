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
- [ ] PR mẫu chạy xanh cả 3 job
- [ ] Deploy thử thành công lên `vibe-run-planner.khoauth.workers.dev`
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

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
- Từ T02 (Low): `@cloudflare/vite-plugin` chép `.dev.vars` vào `apps/app/dist/run_planner/` khi build; đảm bảo không job hay artifact nào gom `dist/`.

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
