# Ghi nhớ chung cho agent

Những điều rút ra khi làm việc với Penn, dùng chung cho Claude Code và Codex. Luật nằm ở `AGENTS.md`; file này chỉ chứa thói quen và mẹo. Thêm mục mới khi Penn dặn một điều cần nhớ lâu; không ghi đường dẫn tuyệt đối, email hay dữ liệu cá nhân.

## Giao tiếp
- **Luôn trả lời Penn bằng tiếng Việt**: báo cáo, câu hỏi, tóm tắt. Thuật ngữ kỹ thuật và tên file giữ nguyên. (Penn dặn 2026-12-08.)

## Môi trường
- Làm trực tiếp trên Windows (Git Bash hoặc PowerShell), **không dùng WSL**. Penn đã tắt Smart App Control (2026-12-06) nên workerd, lefthook, semgrep, osv-scanner chạy được. Gặp lỗi "blocked by Device Guard" hoặc `spawn UNKNOWN` thì kiểm lại trạng thái Smart App Control trước.
- Dùng `pnpm exec` thay `npx`.
- **Codex phải mở ở gốc repo.** `.codex/hooks.json` gọi hook bằng đường dẫn tương đối (`node .claude/hooks/...`); mở ở thư mục con thì hook không tìm thấy file và không chặn gì. Hook của Codex cần bật trong config người dùng (cờ `codex_hooks`, xem tài liệu Codex). Cho tới khi xong T35, guard sửa file (`guard-files`) chưa bắt được `apply_patch` của Codex: tự giữ luật 3 và 7 của `AGENTS.md`.

## Hook guard-bash chặn theo chữ
`.claude/hooks/guard-bash.mjs` khớp chữ trên **toàn bộ** lệnh shell, kể cả heredoc, commit message và tên file:
- có cả "wrangler" và "deploy", hoặc "wrangler" và "secret" → bị chặn;
- có "push" và "main" trong cùng lệnh → bị chặn (`gh pr create` không cần `--base main`);
- có cụm push kèm cờ force → bị chặn;
- xoá đệ quy bị chặn; nhờ Penn xoá, không lách.

Cách làm đúng: ghi file có các chữ đó bằng công cụ sửa file (không qua heredoc); tách lệnh `git add` và `git commit`; viết PR body ra file tạm rồi `--body-file`. Đây là chặn đúng mục đích, chỉ tách lệnh cho hợp lệ, không lách.

## Tăng tốc `/task` (Penn chọn 2026-12-08)
- Giữ đủ các bước, nhưng chạy song song `security-reviewer`, `code-reviewer` (cùng `ui-reviewer`, `science-checker` khi cần) trong một lượt, rồi sửa gộp một lần.
- Soát một lần khi task đã đủ phần, không soát từng nửa.
- Task engine hoặc science: ngay trong plan nêu rõ số nào có nguồn, số nào là "quy tắc app", để Penn quyết một lần từ đầu.
- Phần không phụ thuộc dữ liệu đang chờ thì code trước.
- Tự làm không cần hỏi: commit, push nhánh `task/*`, mở hoặc sửa PR nháp, cập nhật `TASKS.md`. Vẫn hỏi: duyệt plan, quy tắc và số khoa học, thư viện, schema/migration, secret/binding, merge, `.github/`, harness.
