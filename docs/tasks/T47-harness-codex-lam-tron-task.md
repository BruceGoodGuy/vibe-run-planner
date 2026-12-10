# T47 · Harness để Codex làm trọn task, Claude chỉ review

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | harness (`scripts/harness/`, `.claude/hooks/`, `.claude/agents/`, `AGENTS.md`, `docs/AGENT-NOTES.md`) |
| Phụ thuộc | T35, T36 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | — |

## Mục tiêu
Codex làm một task từ đầu tới cuối, kể cả lượt sửa sau review. Claude chỉ đọc diff và ghi danh sách cần sửa. Không còn tick sớm, không còn bị hook hay trust policy chặn giữa chừng rồi Claude phải làm nốt (đợt T03/T07/T09/T14/T37 ngày 2026-12-10).

## Phạm vi
1. **Script chạy Codex theo lô trong repo:** `scripts/harness/codex-run.ps1`. Bản nháp đang chạy được nằm ngoài repo, Claude đưa vào Ghi chú hoặc nhánh khi bắt đầu. Script có hai chế độ:
   - `lam`: plan đã duyệt thì code tới khi xanh;
   - `sua`: đọc mục "Review lượt N" trong Ghi chú, sửa từng ý rồi tick ý đó.

   Prompt ghi rõ: chỉ tick tiêu chí nghiệm thu khi cả task xong; còn CHỜ PENN thì giữ `doing`.
2. **Mở khoá file bảo vệ theo từng đường dẫn:** thêm biến `RUN_PLANNER_ALLOW_PROTECTED_PATHS`, các đường dẫn cách nhau bằng dấu phẩy. Hook (`guard-files`, `guard-bash`, `codex-hooks`) chỉ mở đúng các file trong danh sách. `RUN_PLANNER_ALLOW_PROTECTED=1` giữ nguyên cho task harness. Task được duyệt sửa file bảo vệ thì ghi danh sách vào Ghi chú, theo dòng `Mở khoá: <đường dẫn>, ...`. Script đọc dòng đó và đặt biến.
3. **Kiểm tick sớm bằng máy:** `pnpm check` đỏ nếu file task có tiêu chí nghiệm thu `[x]` trong khi `TASKS.md` ghi `todo` hoặc `doing`. Ngoại lệ là dòng có ghi "(lượt 1)" hoặc "(lượt N)".
4. **Mẫu review cố định:** ghi vào `docs/WORKFLOW.md` và skill review. Kết quả review ghi vào Ghi chú dưới tiêu đề `### Review lượt N (<người soát>, <ngày>)`. Mỗi ý là một checkbox `- [ ] [Phải sửa|Nên sửa] file:dòng · vấn đề · cách sửa`. Codex ở chế độ `sua` tick từng ý khi đã sửa và ghi commit đã sửa.
5. **Soát thư viện ngay lúc plan:** subagent `planner` chạy thử cài trước cho mọi thư viện mới (`pnpm add --dry-run` hoặc cách tương đương không ghi lockfile). Nếu bị trust policy hay license chặn thì nêu ngay trong plan, kèm phương án thay thế.
6. **Codex tin cậy hook lâu dài:** ghi vào `docs/AGENT-NOTES.md` cách Penn đặt trust cho repo trong cấu hình Codex của máy. Agent không sửa cấu hình ngoài repo. Sau đó script bỏ cờ `--dangerously-bypass-hook-trust`.

## Ngoài phạm vi
- Đổi luật duyệt của Penn (luật 2, 3 AGENTS.md)
- Tự động merge PR

## Tiêu chí nghiệm thu
- [ ] `RUN_PLANNER_ALLOW_PROTECTED_PATHS` chỉ mở đúng file đã liệt kê. File harness khác và đường dẫn lách (`../`, chữ hoa/thường, gạch chéo ngược) vẫn bị chặn. Có test trong `scripts/harness`.
- [ ] `pnpm check` đỏ khi có tick sớm, xanh khi task ở `review`/`done` hoặc dòng có ghi lượt. Có test.
- [ ] Chạy thử script ở chế độ `sua` trên một task mẫu: Codex sửa và tick đủ các ý review, không tick tiêu chí nghiệm thu. Ghi kết quả vào Ghi chú.
- [ ] Chạy thử không có cờ bypass mà hook vẫn chặn đúng (lệnh có chữ deploy bị chặn).
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` (task nới cách mở khoá file bảo vệ)

## Test bắt buộc
- Unit test cho phần đọc `RUN_PLANNER_ALLOW_PROTECTED_PATHS` và kiểm tick sớm (`scripts/**/*.test.mjs`)

## Ghi chú
_Agent điền khi làm._

- CHỜ PENN: duyệt plan docs/tasks/T47/plan.md

### Penn duyệt ngày 2026-12-10

- Claude soạn nháp sau khi Penn hỏi vì sao usage Claude cao dù Codex làm task. Penn: "đồng ý T47, tạo task luôn".
- Luật 3: task sửa harness, nên Penn mở Codex với `RUN_PLANNER_ALLOW_PROTECTED=1`. Không cài thư viện mới. Cần thư viện thì hỏi lại.
- Bản nháp script đang chạy được: `docs/tasks/T47/ban-nhap-codex-tu-chay.ps1` (chép từ scratchpad của Claude). Dời thành `scripts/harness/codex-run.ps1` rồi xoá bản nháp. Lỗi đã biết: prompt ghi "tick tiêu chí đã đạt" khiến Codex tick sớm.
- Vẫn theo `/task`: planner lập plan, trình Penn, chờ duyệt rồi mới code.
