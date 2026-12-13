# Quy trình làm một task

Lệnh `/task` chạy đúng các bước dưới đây. Mỗi bước có **cổng chặn**: chưa qua thì không sang bước sau.

## Bước 1 · Đọc
- Đọc `docs/tasks/TASKS.md` và chọn task: đúng ID được truyền vào, hoặc task `todo` đầu tiên có mọi task phụ thuộc đã `done`.
- Đọc file task, các mục spec mà task trỏ tới và code hiện có ở các module liên quan.
- Nếu task có màn hình: đọc `design/screens/<Tên>.html` và xem `design/screens/png/<Tên>.png` của các màn ghi trong task.

## Bước 2 · Lập plan và hỏi (chưa sửa file)
Dùng subagent `planner` hoặc plan mode. Trình bày cho Penn:
1. Hiểu task thế nào (2–3 câu).
2. File sẽ tạo hoặc sửa, theo module.
3. Test sẽ viết: unit, e2e, bảo mật.
4. Rủi ro và điểm chưa rõ.
5. **Câu hỏi.** Nếu không có câu hỏi thì ghi rõ "không có".
6. Việc cần Penn cho phép: thư viện mới, schema DB, secret.

**CỔNG:** dừng và chờ Penn trả lời "duyệt" hoặc sửa plan.

- Ghi câu trả lời của Penn vào "Ghi chú" của task dưới tiêu đề `### Penn duyệt lượt N ngày YYYY-MM-DD`. Task cần quyết theo dữ liệu (ví dụ thu số liệu trước, áp dụng sau) thì duyệt nhiều lượt; mỗi lượt ghi rõ phạm vi được làm.
- Đổi Mục tiêu hay Phạm vi so với file task: **không viết đè**. Thêm dòng `Đổi phạm vi (Penn duyệt ngày …): …` ngay dưới mục đó. Việc bị bỏ mà vẫn cần làm thì tạo task mới bằng `/new-task`.

## Bước 3 · Code
- Tạo nhánh `task/<ID>-<slug>` từ `main`.
- Đánh dấu task `doing` trong `TASKS.md`.
- Code `domain` thì viết test trước rồi mới cài đặt.
- Commit nhỏ theo Conventional Commits, mô tả bằng tiếng Việt.

## Bước 4 · Test
- `pnpm check`: typecheck, lint, unit, dependency rules.
- E2E ở máy: `pnpm test:e2e e2e/<file>.spec.ts ...` cho các file liên quan tới phần vừa sửa, cả hai profile `iphone-14-pro-max` và `desktop`, kèm axe. Sửa component chung, khung app, đăng nhập hay CSS chung thì kể cả các màn dùng chúng.
- Toàn bộ e2e chạy trên CI (3 máy). Ở máy chỉ chạy toàn bộ khi cần tìm lỗi mà CI báo.
- Task có giao diện thì giao subagent `ui-reviewer` mở app qua Playwright MCP, chụp màn hình 430 × 932 và so với `docs/DESIGN.md`.

**CỔNG:** mọi lệnh phải xanh trước khi mở PR, và CI phải xanh toàn bộ trước khi merge. Không được tắt, bỏ qua hay xoá test để cho qua.

## Bước 5 · Bảo mật
- `./scripts/security-scan.sh`: gitleaks, osv-scanner, semgrep.
- Subagent `security-reviewer` soát diff theo `docs/SECURITY.md`.

**CỔNG:** không còn phát hiện mức High hay Critical. Phát hiện mức Medium thì sửa, hoặc ghi lý do chấp nhận vào PR.

## Bước 6 · Kiểm khoa học (chỉ task có nhãn `science`)
- Subagent `science-checker` đối chiếu code với `docs/plan-engine-spec.md` và chạy golden fixtures.

**CỔNG:** không có sai lệch so với spec. Nếu spec cần đổi thì hỏi Penn, không tự sửa.

## Bước 7 · Hoàn tất
- Cập nhật `TASKS.md` thành `review`. Ghi các quyết định vào mục "Ghi chú" của file task.
- Dọn hệ quả của quyết định: tìm các ghi chú dạng "chỉ cần nếu…", "chờ T…" ở task khác hoặc spec mà quyết định vừa chốt làm thừa ra; chốt chúng (sửa spec thì hỏi Penn).
- `git push -u origin task/<ID>-<slug>` (tự làm, không hỏi), rồi `gh pr create --draft` theo mẫu PR.
- Báo lại cho Penn: đã làm gì, link PR, việc còn lại.

Penn review và merge PR. CI deploy khi merge vào `main`. Sau khi merge, Penn chạy `/status` hoặc bảo agent đổi task thành `done`.

## Bàn giao giữa Claude Code và Codex
Áp dụng ở mọi bước. Bị chặn vì cần Penn làm tay thì báo theo mẫu `CHỜ PENN:` trong `docs/AGENT-NOTES.md`. Codex là dự phòng khi Claude Code hết token, hai bên không chạy song song.
- Qua mỗi cổng, và trước khi dừng giữa chừng, cập nhật `HANDOFF.md` ở gốc repo theo mẫu `docs/HANDOFF.template.md` (file đã gitignore). Hook Stop nhắc khi đang ở nhánh `task/*` mà HANDOFF cũ hơn thay đổi gần nhất quá 30 phút.
- Bên nhận: đọc `HANDOFF.md` (hook SessionStart in sẵn), rồi mục "Ghi chú" của task. Plan đã duyệt thì làm tiếp, không lập plan lại; cổng chưa qua thì vẫn phải qua.
- Quyết định và câu trả lời của Penn luôn ghi vào "Ghi chú" của task, vì HANDOFF không được commit.

## Khi phát sinh việc mới
Dùng `/new-task <mô tả>` để tạo file task theo mẫu. Không nhét thêm việc vào task đang làm.
