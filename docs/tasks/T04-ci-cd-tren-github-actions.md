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
- [ ] Deploy thử thành công lên `run-planner.<subdomain>.workers.dev`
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
