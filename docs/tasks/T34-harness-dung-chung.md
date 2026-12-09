# T34 · Harness dùng chung: luật, đồng bộ, ghi chú bàn giao

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | công cụ (`scripts/`, `.claude/`, `.agents/`, `.codex/`) |
| Phụ thuộc | T01 |
| Nhãn | — |
| Màn hình mẫu | — |
| Spec | `docs/WORKFLOW.md`, `CLAUDE.md` |

## Mục tiêu
Claude Code và Codex làm việc theo cùng một bộ luật và quy trình, và bàn giao được cho nhau giữa chừng một task (Codex là phương án dự phòng khi Claude hết token, không chạy song song).

## Phạm vi
- `AGENTS.md` là nguồn luật gốc; `CLAUDE.md` chỉ còn `@AGENTS.md` cộng vài dòng riêng cho Claude.
- `scripts/sync-harness.mjs` sinh `.agents/skills/*` và `.codex/agents/*.toml` từ `.claude/skills` và `.claude/agents`. `pnpm harness:check` (nằm trong `pnpm check`) báo lỗi khi lệch.
- `HANDOFF.md` ở gốc repo, nằm trong `.gitignore`, theo mẫu cố định: ai viết và lúc nào; task nào, đang ở bước mấy của WORKFLOW; việc đã xong; bước kế tiếp; bẫy cần tránh.
- Hook SessionStart in `HANDOFF.md` ra. Hook Stop nhắc cập nhật file này khi có thay đổi chưa commit.
- `docs/AGENT-NOTES.md`: ghi nhớ bền dùng chung (trả lời tiếng Việt, mẹo về hook, Windows và Smart App Control, cách tăng tốc `/task`).
- Cập nhật `docs/WORKFLOW.md`: thêm bước bàn giao.

## Ngoài phạm vi
- Guard của Codex và ánh xạ quyền (T35).

## Tiêu chí nghiệm thu
- [x] Sửa một skill trong `.claude/` mà chưa chạy sync thì `pnpm check` đỏ; chạy sync xong thì xanh.
- [x] Trong `AGENTS.md` và `.agents/` không còn chữ `.Codex/` hay luật push cũ.
- [ ] `git check-ignore HANDOFF.md` khớp. Mở phiên mới (cả Claude lẫn Codex) thì thấy nội dung `HANDOFF.md` trong context.
- [x] `pnpm check` và `pnpm test:e2e` xanh.
- [x] Qua `security-reviewer`: không lộ đường dẫn tuyệt đối hay dữ liệu cá nhân trong các file được commit.

## Test bắt buộc
- Unit test cho `sync-harness`: chuyển frontmatter `.md` sang `.toml` đúng; phát hiện được lệch.
- Unit test cho hook SessionStart: có `HANDOFF.md` thì in ra, không có thì không lỗi.

## Ghi chú
_Claude điền khi làm._

### Hỏi đáp và quyết định (2026-12-09, Penn duyệt plan)
- Codex chỉ là dự phòng khi Claude hết token, không chạy song song.
- Một nguồn gốc duy nhất (`AGENTS.md` và `.claude/`), mỗi công cụ một lớp vỏ mỏng sinh bằng script.
- `HANDOFF.md` để trong `.gitignore` (hai bên chạy trên cùng máy). Thông tin cần giữ lâu vẫn ghi vào mục "Ghi chú" của file task.
- Penn cho phép sửa `.claude/` trong phạm vi task này.
- Plan chi tiết (planner) Penn duyệt, theo đề xuất cả 3 câu:
  1. `.codex/hooks.json` commit ở T34: SessionStart, Stop và các guard hiện có, đường dẫn tương đối tới `.claude/hooks/` (Codex không mất guard trong lúc chờ T35).
  2. Hook Stop chỉ chặn trên nhánh `task/*` khi chưa có `HANDOFF.md` hoặc HANDOFF cũ hơn thay đổi gần nhất quá 30 phút.
  3. Xoá `.codex/hooks/*.mjs` (bản sao); thêm `Edit(./AGENTS.md)`, `Edit(./.agents/**)`, `Edit(./.codex/**)` vào `ask` của `.claude/settings.json`.
- Agent `.md` → `.toml`: giữ `name`, `description`, thân thành `developer_instructions`; bỏ `tools`/`model`/`permissionMode` (T35 ánh xạ quyền), agent chỉ đọc có câu dặn; khoá lạ thì script báo lỗi. Skill: frontmatter chỉ giữ `name`, `description`; khoá riêng của Claude đổi thành "Ghi chú cho Codex".
- Kết quả review (2026-12-09):
  - security-reviewer: ĐẠT, không có Critical/High. Đã sửa: session-context ghi rõ HANDOFF chỉ là ghi chú, plan đã duyệt chỉ tin "Ghi chú" của task (L1); sync chỉ xoá file nằm hẳn trong `.agents/skills`, `.codex/agents` và `diffPlan` trả object có cấu trúc (L2); luật 3 của `AGENTS.md` gồm cả `scripts/sync-harness.mjs`, `scripts/harness/` (L3, việc thêm vào `ask` để T35 xin duyệt). Chuyển T35: đường dẫn tương đối của `.codex/hooks.json` (Medium); `docs/AGENT-NOTES.md` dặn mở Codex ở gốc repo.
  - code-reviewer: không có "Phải sửa". Đã sửa: stop-gate dùng `--untracked-files=all` (thư mục chưa track bỏ sót file vừa sửa), có test chặn lỗi quay lại; lint thêm `docs/HANDOFF.template.md` và `.codex/hooks.json`; TOML nhiều dòng escape ký tự điều khiển; cắt HANDOFF theo ký tự; `.gitignore` dùng `/HANDOFF.md`; WORKFLOW ghi "agent".
- Kiểm tiêu chí 3: hook session-context chạy trực tiếp in đúng HANDOFF (test tự động + chạy tay). Phần Codex cần Penn mở một phiên Codex ở gốc repo để xác nhận.
- Hiện trạng: `.agents/`, `.codex/`, `AGENTS.md` là bản sao chưa commit, đã lệch (luật push cũ, chữ `.Codex/`), `hooks.json` dùng đường dẫn tuyệt đối.
