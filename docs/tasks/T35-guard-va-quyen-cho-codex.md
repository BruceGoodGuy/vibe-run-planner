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
- [ ] Với payload mẫu của Codex, đều bị chặn: patch sửa `.github/`, `.claude/` hoặc `docs/plan-engine-spec.md`; đọc `.dev.vars`; push có cờ force; lệnh deploy.
- [ ] Chạy thật trong Codex: cả 4 thao tác trên đều bị chặn, có ghi lại bằng chứng.
- [ ] Hook của Claude vẫn chặn như cũ (test hồi quy).
- [ ] `pnpm check` và `pnpm test:e2e` xanh.
- [ ] Qua `security-reviewer`.

## Test bắt buộc
- Unit test cho từng guard, dùng payload mẫu của cả hai công cụ (gồm patch có Add, Update, Delete và Move to).

## Ghi chú
_Claude điền khi làm._

### Cần kiểm khi làm
- Tài liệu Codex (https://developers.openai.com/codex/hooks): sửa file đi qua `apply_patch`, matcher `Edit|Write` không bắt được; chưa rõ đủ các trường `tool_input` của `Bash`.
- Chuyển từ T34 (security-reviewer, Medium): `.codex/hooks.json` dùng đường dẫn tương đối `node .claude/hooks/...`; mở Codex ở thư mục con thì node không tìm thấy file, thoát mã 1 (không phải 2) nên không chặn gì. Dùng đường dẫn tính từ gốc repo (biến gốc dự án nếu Codex có, hoặc `git rev-parse --show-toplevel`) và thêm test chạy hook từ thư mục con.
- Chuyển từ T34 (code-reviewer): matcher `Read|Edit|Write|MultiEdit` không khớp tool của Codex, nên `guard-files` và `format` hiện không chạy trong Codex, chỉ `guard-bash` chạy. Hook của Codex cần bật cờ `codex_hooks` trong config người dùng. Kiểm Stop dùng exit 2 + stderr có được Codex hiểu như Claude không.
- Chuyển từ T34 (security-reviewer, Low): `pnpm harness:sync` ghi `.agents/`, `.codex/agents/` qua Bash nên không đi qua luật `ask` của Edit; cân nhắc thêm `Edit(./scripts/sync-harness.mjs)`, `Edit(./scripts/harness/**)` vào `ask` (cần Penn duyệt vì là sửa quyền). Hiện đã ghi vào luật 3 của `AGENTS.md`.
- Hook guard-bash chặn nhầm khi nội dung heredoc chứa cụm push kèm cờ force (gặp khi tạo file task T34/T35).
- Một nguồn cộng đồng nói Codex không cho hook sửa input (`updatedInput`) của tool khác ngoài shell: chỉ dùng chặn, không dùng sửa.
