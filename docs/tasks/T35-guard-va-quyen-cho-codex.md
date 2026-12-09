# T35 · Guard và quyền cho Codex

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | công cụ (`.claude/hooks`, `.codex/`) |
| Phụ thuộc | T34 |
| Nhãn | security |
| Màn hình mẫu | — |
| Spec | `docs/SECURITY.md`, `CLAUDE.md` luật 3 và 7 |

## Mục tiêu
Khi Codex chạy, các luật "không bao giờ" và "phải hỏi riêng" bị chặn chắc chắn như với Claude.

## Phạm vi
- Logic hook dùng chung kèm lớp chuẩn hoá payload: Claude (`Edit`, `Write`, `Bash`) và Codex (`apply_patch`, đọc tên file từ header của patch; `Bash`).
- `guard-bash` chặn đọc `.dev.vars` hoặc `.env*` qua lệnh shell (`cat`, `type`, `Get-Content`, ...).
- `hooks.json` của Codex dùng đường dẫn tương đối.
- Ánh xạ `permissions` của `.claude/settings.json` sang `approval_policy` và `sandbox_mode` trong `.codex/config.toml`.
- Chạy thử với Codex thật, ghi kết quả vào Ghi chú.

## Ngoài phạm vi
- Dùng Codex chạy song song với Claude.

## Tiêu chí nghiệm thu
- [x] Với payload mẫu của Codex, đều bị chặn: patch sửa `.github/`, `.claude/` hoặc `docs/plan-engine-spec.md`; đọc `.dev.vars`; push có cờ force; lệnh deploy.
- [ ] Chạy thật trong Codex: cả 4 thao tác trên đều bị chặn, có ghi lại bằng chứng. (chờ Penn)
- [x] Hook của Claude vẫn chặn như cũ (test hồi quy).
- [x] `pnpm check` và `pnpm test:e2e` xanh.
- [x] Qua `security-reviewer`.

## Test bắt buộc
- Unit test cho từng guard, dùng payload mẫu của cả hai công cụ (gồm patch có Add, Update, Delete và Move to).

## Ghi chú
_Claude điền khi làm._

### Hỏi đáp và quyết định (2026-12-09, Penn duyệt plan, theo đề xuất cả 3)
- Tài liệu Codex (https://learn.chatgpt.com/docs/hooks): tool shell tên `Bash` (`tool_input.command`); sửa file là `apply_patch` (patch ở `tool_input.command`); matcher là regex; chặn bằng exit 2 + stderr; **không hỗ trợ `ask`**; hook chạy với cwd của phiên, không có biến gốc project; hook và `.codex/config.toml` của repo chỉ chạy khi project được trust và hook được review trong `/hooks`.
- 1. Codex sửa file harness hoặc file "phải hỏi" thì chặn cứng; Penn mở khoá bằng cách mở Codex với `RUN_PLANNER_ALLOW_PROTECTED=1`.
- 2. Thêm `Edit(./scripts/sync-harness.mjs)`, `Edit(./scripts/harness/**)` vào `ask` của `.claude/settings.json`.
- 3. `.codex/config.toml`: `sandbox_mode = "workspace-write"`, `approval_policy = "on-request"`.
- Lệnh hook trong `.codex/hooks.json` đi qua loader tự tìm gốc repo; không tìm thấy hook thì exit 2 (fail-closed).

### Kết quả làm (2026-12-09)
- Chính sách file dùng chung ở `.claude/hooks/payload.mjs` (`targetFiles`, `repoRelative`, `fileViolation`); `guard-files`, `guard-bash`, `format` cùng dùng.
- `.codex/hooks.json` sinh bởi `node .claude/hooks/codex-hooks.mjs --write`. Loader đặt `RUN_PLANNER_AGENT=codex` và so SHA-256 của `.claude/hooks/*.mjs` với hash ghi cứng (Codex không đòi duyệt lại khi file hook đổi, chỉ khi `hooks.json` đổi); lệch thì chặn, trừ khi có `RUN_PLANNER_ALLOW_PROTECTED=1`.
- Review lượt 2 (security): KHÔNG ĐẠT vì bản đầu so với `origin/main` (ref cục bộ, agent tự dời được) → đổi sang hash ghi cứng. Vá thêm: heredoc khi có dòng nối `\`, `cat` bị định nghĩa lại, `PATH=`; escape `` ` `` và `^`; `rm -r -f`; `HEAD:.env`; input rỗng trong Codex.
- Review lượt 3 (security): KHÔNG ĐẠT vì `git rev-parse` đi theo `core.worktree` (agent ghi được) → loader tự đi ngược lên từ cwd tìm `.codex/hooks.json`, truyền `RUN_PLANNER_ROOT`; Codex patch ra ngoài repo thì chặn; hash theo từng file (JSON); `REDEFINES` thêm `hash`, `source`, `.`, `PATH+=`. Giới hạn chấp nhận: TOCTOU giữa lúc tính hash và lúc import (cần ghi được vào `.claude/hooks` trước).
- Review lượt 4 (security): ĐẠT. Vá thêm Medium: loader chọn thư mục tổ tiên xa nhất; Codex không tạo được `.codex/`, `.claude/`, `.git/` ở mọi cấp. Low còn lại: `stop-gate` dùng `git status` (theo `core.worktree`), nay `.git/` đã bị chặn ghi qua `apply_patch`.
- Review lượt 1: code-reviewer chỉ ra chữ hoa (NTFS), glob secret, heredoc qua pipe. security-reviewer KHÔNG ĐẠT với 3 High: tên 8.3, `::$DATA`, `\\?\`; header patch có khoảng trắng đầu dòng, payload lạ thì fail-open; Codex ghi file harness qua shell để tắt guard. Đã vá cả ba (commit 4e20b3b), thêm test cho từng cách lách.
- Giới hạn còn lại (ghi ở `docs/AGENT-NOTES.md`): guard theo chữ trong shell là best-effort; lệnh local thuộc luật 3 (`drizzle-kit generate`, `git reset`) không bị chặn; `node`/`git` phải có trong PATH.
- Chưa chạy thật trong Codex. Lệnh loader mới thử qua bash, chưa thử dưới PowerShell/cmd. Penn kiểm theo các bước trong PR.

### Cần kiểm khi làm
- Tài liệu Codex (https://developers.openai.com/codex/hooks): sửa file đi qua `apply_patch`, matcher `Edit|Write` không bắt được; chưa rõ đủ các trường `tool_input` của `Bash`.
- Chuyển từ T34 (security-reviewer, Medium): `.codex/hooks.json` dùng đường dẫn tương đối `node .claude/hooks/...`; mở Codex ở thư mục con thì node không tìm thấy file, thoát mã 1 (không phải 2) nên không chặn gì. Dùng đường dẫn tính từ gốc repo (biến gốc dự án nếu Codex có, hoặc `git rev-parse --show-toplevel`) và thêm test chạy hook từ thư mục con.
- Chuyển từ T34 (code-reviewer): matcher `Read|Edit|Write|MultiEdit` không khớp tool của Codex, nên `guard-files` và `format` hiện không chạy trong Codex, chỉ `guard-bash` chạy. Hook của Codex cần bật cờ `codex_hooks` trong config người dùng. Kiểm Stop dùng exit 2 + stderr có được Codex hiểu như Claude không.
- Chuyển từ T34 (security-reviewer, Low): `pnpm harness:sync` ghi `.agents/`, `.codex/agents/` qua Bash nên không đi qua luật `ask` của Edit; cân nhắc thêm `Edit(./scripts/sync-harness.mjs)`, `Edit(./scripts/harness/**)` vào `ask` (cần Penn duyệt vì là sửa quyền). Hiện đã ghi vào luật 3 của `AGENTS.md`.
- Hook guard-bash chặn nhầm khi nội dung heredoc chứa cụm push kèm cờ force (gặp khi tạo file task T34/T35).
- Một nguồn cộng đồng nói Codex không cho hook sửa input (`updatedInput`) của tool khác ngoài shell: chỉ dùng chặn, không dùng sửa.
