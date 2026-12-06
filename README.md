# Run Planner — bộ harness cho Claude Code

Bộ này biến Claude Code thành một quy trình làm việc cố định: mỗi task được đọc kỹ, lập plan, **hỏi bạn trước khi code**, rồi test (Playwright trên iPhone 14 Pro Max), quét bảo mật và kiểm khoa học trước khi mở PR.

## Cài đặt (một lần)

1. **Giải nén** bộ này vào thư mục gốc của repo, kể cả các thư mục ẩn `.claude/` và `.github/`.
2. **Chạy script cài đặt:**
   ```bash
   chmod +x scripts/*.sh
   ./scripts/bootstrap.sh
   ```
   Script kiểm Node 22, pnpm, gh, gitleaks và cài những gì còn thiếu. Chạy lại bao nhiêu lần cũng được.
3. **Mở Claude Code và làm task đầu tiên:**
   ```bash
   claude
   /task T01
   ```
   Claude lập plan và chờ bạn duyệt rồi mới dựng repo.
4. **Sau khi T01 xong:**
   - chạy lại `./scripts/bootstrap.sh` để cài dependency và trình duyệt test;
   - chạy `pnpm exec wrangler login` một lần.
5. **Sau khi T04 xong:** chạy `./scripts/setup-github.sh` một lần. Script hỏi Cloudflare API token, đặt secret cho GitHub Actions và tạo environment `production` cần bạn duyệt mỗi lần deploy.

**Việc bạn phải tự làm**, vì liên quan tới secret:
- điền `apps/app/.dev.vars`;
- chạy `wrangler secret put` cho production;
- duyệt deploy trên GitHub.

## Dùng hằng ngày

| Lệnh | Việc |
|---|---|
| `/task` | Làm task kế tiếp đủ điều kiện |
| `/task T14` | Làm một task cụ thể |
| `/status` | Xem tiến độ, đồng bộ với PR đã merge |
| `/new-task <mô tả>` | Thêm việc mới thành task |
| `/review-science` | Soát toàn bộ engine so với spec |
| `/security-scan` | Soát bảo mật toàn repo |

**Một vòng `/task`:**
1. Claude đọc task và trình bày plan cùng câu hỏi. **Bạn duyệt hoặc sửa.**
2. Claude code trên nhánh `task/...`, chạy test, các subagent soát bảo mật, khoa học và giao diện.
3. Claude hỏi trước khi push, rồi mở PR nháp.
4. Bạn review và merge trên GitHub. CI tự deploy sau khi bạn bấm duyệt environment `production`.

## Trong bộ này có gì

```
CLAUDE.md                      luật chung cho Claude (ngắn, trỏ tới docs)
design/                        32 màn hình mẫu đã chốt: index.html, HTML chạy được, ảnh PNG
docs/
  ARCHITECTURE.md              modular monolith, module, tầng, quy tắc phụ thuộc
  plan-engine-spec.md          công thức, quy tắc V01–V15, kiểm chứng AI, nguồn khoa học
  DESIGN.md                    màu theo vai trò, quy tắc mobile + a11y, bảng màn hình → artboard
  SECURITY.md · PWA.md · TESTING.md · WORKFLOW.md
  tasks/TASKS.md + T01…T32     32 task, mỗi task có tiêu chí nghiệm thu và test bắt buộc
.claude/
  settings.json                quyền: tự sửa file và chạy test; hỏi khi cài thư viện,
                               sửa schema, push; cấm đọc secret, deploy, force push
  hooks/                       chặn lệnh nguy hiểm, bảo vệ migration và golden fixture,
                               tự format, không cho báo "xong" khi test còn đỏ
  agents/                      planner, code-reviewer, e2e-tester, security-reviewer,
                               science-checker, ui-reviewer
  skills/                      /task, /status, /new-task, /review-science, /security-scan,
                               athletic-telemetry-ui (design system)
.mcp.json                      Playwright MCP (giả lập iPhone 14 Pro Max)
.github/                       CI (check, e2e), Security (gitleaks, osv, semgrep), Deploy
scripts/                       bootstrap, setup-github, security-scan, check
playwright.config.ts · .dependency-cruiser.cjs · lefthook.yml · .semgrep/ · templates/
```

## Lưu ý

- **Domain:** app dùng `vibe-run-planner.khoauth.workers.dev`. Passkey gắn với domain này, nên **không đổi tên Worker hay subdomain** sau khi đã đăng ký passkey.
- **File của harness được bảo vệ:** Claude phải hỏi bạn trước khi sửa `.claude/`, `.github/`, `CLAUDE.md` và `docs/plan-engine-spec.md`.
- **Hook cần Node:** hook viết bằng Node nên chạy được trên macOS, Linux và Windows.
