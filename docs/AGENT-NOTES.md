# Ghi nhớ chung cho agent

Những điều rút ra khi làm việc với Penn, dùng chung cho Claude Code và Codex. Luật nằm ở `AGENTS.md`; file này chỉ chứa thói quen và mẹo. Thêm mục mới khi Penn dặn một điều cần nhớ lâu; không ghi đường dẫn tuyệt đối, email hay dữ liệu cá nhân.

## Giao tiếp
- **Luôn trả lời Penn bằng tiếng Việt**: báo cáo, câu hỏi, tóm tắt. Thuật ngữ kỹ thuật và tên file giữ nguyên. (Penn dặn 2026-12-08.)
- **Bị chặn vì cần Penn làm tay** (chụp ảnh, trình duyệt không chạy, cấp quyền): mở đầu tin nhắn bằng `CHỜ PENN:`, nêu việc cụ thể và khối lượng (ví dụ "120 ảnh, khoảng 40 phút"), kèm cách làm nhẹ hơn nếu có (bớt lưới). Đừng để câu chờ lẫn giữa đoạn báo cáo: lần T33 Penn tưởng agent chưa làm gì. (T36)

## Môi trường
- Làm trực tiếp trên Windows (Git Bash hoặc PowerShell), **không dùng WSL**. Penn đã tắt Smart App Control (2026-12-06) nên workerd, lefthook, semgrep, osv-scanner chạy được. Gặp lỗi "blocked by Device Guard" hoặc `spawn UNKNOWN` thì kiểm lại trạng thái Smart App Control trước.
- Dùng `pnpm exec` thay `npx`.
## Codex (T35)
- Hook và `.codex/config.toml` của repo chỉ chạy khi project đã được trust và hook đã được duyệt trong `/hooks`. Penn làm việc này một lần trên mỗi máy; sau khi file hook đổi thì duyệt lại.
- `.codex/hooks.json` gọi hook qua một loader `node -e` tự tìm gốc repo bằng cách đi ngược lên từ cwd tới thư mục có `.codex/hooks.json` (không hỏi git, vì `core.worktree` đổi được kết quả), nên mở Codex ở thư mục con vẫn được. Trong Codex, patch ra ngoài gốc repo bị chặn. Cần `node` và `git` trong PATH. Không tìm thấy repo hoặc file hook thì hook chặn (exit 2), không âm thầm bỏ qua.
- Loader so SHA-256 của `.claude/hooks/*.mjs` với hash ghi cứng trong `.codex/hooks.json`; lệch thì chặn mọi thao tác. Codex chỉ đòi Penn duyệt lại khi `hooks.json` đổi, nên agent không sửa được file hook mà Penn không biết. **Sửa bất kỳ file nào trong `.claude/hooks/` thì chạy `node .claude/hooks/codex-hooks.mjs --write`** (test trong `pnpm check` đỏ nếu quên), rồi Penn duyệt lại hook trong `/hooks` của Codex.
- Hook nằm trong repo nên agent có quyền ghi vẫn có thể xoá `.codex/hooks.json` hay sửa `.codex/config.toml` cho phiên sau (qua lệnh viết lách chữ). Muốn chắc hơn, Penn bật hook trong config người dùng `~/.codex/config.toml` (nằm ngoài sandbox).
- Codex không có `ask`, nên sửa file "phải hỏi" của luật 3 (harness, `.github/`, `docs/plan-engine-spec.md`, schema/migration, `wrangler.jsonc`, `design/`) bị chặn cứng: qua `apply_patch`, và qua lệnh shell có thao tác ghi (best-effort theo chữ). Khi Penn đồng ý, Penn mở lại Codex với biến môi trường `RUN_PLANNER_ALLOW_PROTECTED=1`. Biến này không mở khoá file secret.
- Đường dẫn dạng lạ (tên 8.3 như `CLAUDE~1`, `::$DATA`, `\\?\`, dấu chấm cuối) bị chặn. Guard theo chữ không phải ranh giới bảo mật tuyệt đối; Codex vẫn phải tự giữ luật 3 và 7, nhất là với lệnh chạy local thuộc luật 3 như `drizzle-kit generate`, `git reset`, `git rebase`. Lệnh cần mạng (`pnpm add`, `gh pr merge`, push) thì sandbox `workspace-write` buộc xin quyền.
- `[features] hooks = true` trong `.codex/config.toml` theo tài liệu Codex (`codex_hooks` là tên cũ). Nếu Codex không nhận cờ ở config của project thì đặt trong config người dùng.

## Hook guard-bash chặn theo chữ
`.claude/hooks/guard-bash.mjs` khớp chữ trên lệnh shell, kể cả commit message và tên file. Nháy bị bỏ trước khi so khớp. Thân heredoc chỉ được bỏ qua khi cả dòng mở đúng dạng `cat > file <<'EOF'` hoặc `tee [-a] file <<'EOF'` (delimiter nháy đơn, không pipe, không `&&`); mọi heredoc khác vẫn bị so khớp. Glob trên file ẩn (`.*`, `.d?v`) cũng bị chặn:
- có cả "wrangler" và "deploy", hoặc "wrangler" và "secret" → bị chặn;
- có "push" và "main" trong cùng lệnh → bị chặn (`gh pr create` không cần `--base main`);
- có cụm push kèm cờ force → bị chặn;
- xoá đệ quy bị chặn; nhờ Penn xoá, không lách.

Cách làm đúng: ghi file có các chữ đó bằng công cụ sửa file (không qua heredoc); tách lệnh `git add` và `git commit`; viết PR body ra file tạm rồi `--body-file`. Đây là chặn đúng mục đích, chỉ tách lệnh cho hợp lệ, không lách.

## Worktree phụ và hook git (T48)
Hook git đặt `GIT_DIR` và các biến `GIT_*` khác cho lệnh nó chạy, trong đó có vitest ở `pre-push`. Ngày 2026-12-10, test harness kế thừa các biến đó khi push từ worktree phụ, nên đã ghi vào `.git` thật: `core.bare = true`, `core.worktree`, nhánh rác `task/T99-thu`, ghi đè `origin/main` và `origin/HEAD`.
- **Không commit/push từ worktree phụ cho tới khi T48 merge vào `main`.**
- Test trong `scripts/**/*.test.mjs` gọi tiến trình con qua `scripts/harness/git-env.mjs` (`git`, `gitOut`, `spawnClean`), không import `node:child_process` trực tiếp. Có test kiểm điều này. `vitest.config.ts` còn chạy `scripts/harness/test-setup.mjs` để xoá `GIT_*` khỏi env của worker.
- Dấu hiệu bị hỏng: git báo `core.bare and core.worktree do not make sense` hoặc `fatal: this operation must be run in a work tree`; `git branch` có `task/T99-thu`; `origin/main` trỏ commit lạ ("init", "x").
- Khôi phục (ở worktree chính, dừng mọi agent khác trước):
  1. `git config core.bare false` và `git config --unset core.worktree`;
  2. `git switch <nhánh đang làm>`, rồi xoá nhánh rác bằng `git branch -D task/T99-thu`;
  3. `git fetch origin` (lấy lại `origin/main` đúng), rồi `git remote set-head origin main`;
  4. kiểm lại bằng `git config --local --list` và `git for-each-ref refs/remotes/origin`.

## Tăng tốc `/task` (Penn chọn 2026-12-08)
- Giữ đủ các bước, nhưng chạy song song `security-reviewer`, `code-reviewer` (cùng `ui-reviewer`, `science-checker` khi cần) trong một lượt, rồi sửa gộp một lần.
- Soát một lần khi task đã đủ phần, không soát từng nửa.
- Task engine hoặc science: ngay trong plan nêu rõ số nào có nguồn, số nào là "quy tắc app", để Penn quyết một lần từ đầu.
- Phần không phụ thuộc dữ liệu đang chờ thì code trước.
- Tự làm không cần hỏi: commit, push nhánh `task/*`, mở hoặc sửa PR nháp, cập nhật `TASKS.md`. Vẫn hỏi: duyệt plan, quy tắc và số khoa học, thư viện, schema/migration, secret/binding, merge, `.github/`, harness.
