---
name: task
description: Làm một task của Run Planner theo đúng quy trình 7 bước (đọc → plan và hỏi → code → test → bảo mật → khoa học → PR). Dùng khi Penn gõ /task hoặc /task T14.
---

> **Ghi chú cho Codex** (sinh từ frontmatter của Claude Code):
> - Chỉ chạy khi Penn gọi tên skill này, không tự kích hoạt.
> - Đối số (`$ARGUMENTS`): `[ID task, ví dụ T14; bỏ trống để lấy task kế tiếp]`. Lấy từ tin nhắn của Penn; không có thì coi là rỗng.

Làm task **$ARGUMENTS** theo `docs/WORKFLOW.md`. Không bỏ bước, không gộp bước.

## 1. Chọn và đọc
- Nếu `$ARGUMENTS` rỗng: trong `docs/tasks/TASKS.md`, chọn task `todo` đầu tiên có mọi task phụ thuộc đã `done`. Nếu không có task nào đủ điều kiện, báo Penn và dừng.
- Nếu task đang `doing`: đọc mục "Ghi chú" để tiếp tục từ chỗ dừng, không làm lại từ đầu.
- Kiểm `git status`. Có thay đổi chưa commit không thuộc task này thì hỏi Penn trước.

## 2. Plan và hỏi
- Giao subagent `planner` lập plan cho task.
- Trình bày plan cho Penn đúng mẫu của `planner`, ngắn gọn.
- **DỪNG. Chờ Penn trả lời.** Không tạo nhánh, không sửa file trước khi Penn duyệt.
- Ghi câu hỏi và câu trả lời vào mục "Ghi chú" của file task.

## 3. Code
- `git switch -c task/<ID>-<slug>` từ `main` mới nhất.
- Đổi trạng thái task thành `doing` trong `TASKS.md`.
- Domain: viết test trước rồi mới cài đặt. Commit nhỏ, theo Conventional Commits.
- Cần thư viện mới, sửa schema DB hay đụng secret ngoài plan đã duyệt thì hỏi Penn trước.

## 4. Test
- `pnpm check` rồi `pnpm test:e2e e2e/<file>.spec.ts` cho các file liên quan tới phần vừa sửa (cả hai profile). Toàn bộ e2e chạy trên CI và phải xanh trước khi merge. Giao subagent `e2e-tester` viết test e2e còn thiếu.
- Task có giao diện: giao subagent `ui-reviewer` soát (nhắc Penn chạy `pnpm dev` nếu cần).
- Lặp lại cho tới khi xanh. Không skip, không xoá test, không nới assertion để cho qua.

## 5. Bảo mật
- Giao subagent `security-reviewer`. KHÔNG ĐẠT thì sửa rồi soát lại.

## 6. Khoa học (chỉ task có nhãn `science`)
- Giao subagent `science-checker`. LỆCH SPEC thì sửa code; nếu spec có vẻ sai thì hỏi Penn.

## 7. Hoàn tất
- Giao subagent `code-reviewer`, sửa các mục "Phải sửa".
- Tick các tiêu chí nghiệm thu đã đạt trong file task; ghi quyết định vào "Ghi chú".
- Đổi trạng thái thành `review` trong `TASKS.md`. Commit.
- Tự `git push -u origin <nhánh>` và `gh pr create --draft` (Penn cho phép 2026-12-08, không cần hỏi) (dùng mẫu `.github/pull_request_template.md`; điền kết quả test, bảo mật, khoa học).
- Báo Penn bằng tóm tắt 5 dòng: đã làm gì, link PR, việc còn lại hoặc task tiếp theo.
