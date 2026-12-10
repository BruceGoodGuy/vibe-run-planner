# Plan T47 · Harness để Codex làm trọn task

Đang chờ Penn duyệt bước 2 của `/task`.

### Hiểu task

Đưa script chạy Codex vào repo để tiếp tục task đã duyệt (`lam`) và sửa từng ý Claude ghi sau review (`sua`). Harness sẽ kiểm tiêu chí nghiệm thu theo trạng thái task, giới hạn quyền sửa theo từng file Penn duyệt, và chạy hook bằng cấu hình trust do Penn quản lý. Planner sẽ kiểm sớm trust policy và giấy phép của thư viện được đề xuất trong các task sau.

### File sẽ tạo / sửa

**Script và kiểm thử**

- `scripts/harness/codex-run.ps1` và `scripts/harness/codex-run.test.mjs` triển khai và kiểm hai chế độ chạy. Xóa `docs/tasks/T47/ban-nhap-codex-tu-chay.ps1` sau khi chuyển phần cần dùng sang script chính thức.
- `scripts/harness/check-task-acceptance.mjs` và `scripts/harness/check-task-acceptance.test.mjs` kiểm và báo vị trí tick sớm. `package.json` và `scripts/check.sh` gọi cùng phép kiểm trong hai lối chạy kiểm tra toàn repo.
- `scripts/harness/guards.test.mjs` kiểm quyền theo file và loader. Nếu Penn duyệt cách ly môi trường Git, sửa cả test này và `scripts/harness/hooks.test.mjs`.

**Hook**

- `.claude/hooks/payload.mjs` kiểm danh sách đường dẫn, dùng chung qua `fileViolation` trong `.claude/hooks/guard-files.mjs`. Cập nhật thông báo để chỉ cách cấp quyền theo file.
- `.claude/hooks/guard-bash.mjs` áp dụng cùng chính sách cho thao tác shell có thể xác định đầy đủ đích ghi.
- `.claude/hooks/codex-hooks.mjs` giữ bước xác thực SHA-256 khi cấp quyền theo file. Sinh lại `.codex/hooks.json` từ nguồn hook.

**Quy trình và tài liệu**

- `docs/WORKFLOW.md`, `.claude/skills/task/SKILL.md` và `.claude/agents/code-reviewer.md` thống nhất mẫu review, cổng duyệt và điều kiện cập nhật trạng thái.
- `.claude/agents/planner.md` ghi cách kiểm trước trust policy và giấy phép. Dùng `pnpm harness:sync` để sinh `.agents/skills/task/SKILL.md`, `.codex/agents/code-reviewer.toml` và `.codex/agents/planner.toml`.
- `docs/AGENT-NOTES.md` ghi các bước Penn trust repo, duyệt lại hook thay đổi và xác nhận hook đang chặn đúng.
- `docs/tasks/T47-harness-codex-lam-tron-task.md` ghi quyết định của Penn và kết quả thử. `docs/tasks/TASKS.md` cập nhật khi qua các cổng triển khai.

### Thiết kế

1. Script PowerShell nhận chế độ và danh sách task/nhánh, tìm gốc repo từ vị trí script, dùng Codex CLI có sẵn và lưu log riêng cho từng lần chạy. Trước khi khởi chạy, kiểm cây làm việc sạch, đúng nhánh và có phê duyệt trong Ghi chú đã commit. Dừng khi kiểm tra thất bại, đồng bộ nhánh lỗi hoặc Codex thoát lỗi. Khi có phần chờ duyệt, thực hiện phần đã được duyệt và giữ `doing`.
2. Chế độ `sua` nhận lượt review cụ thể và đọc dưới tiêu đề `### Review lượt N (<người soát>, <ngày>)`. Mỗi ý theo mẫu `- [ ] [Phải sửa|Nên sửa] file:dòng · vấn đề · cách sửa`. Tick sau khi sửa và kiểm tra ý đó, rồi ghi commit tương ứng. Chỉ tick tiêu chí nghiệm thu khi đã hoàn tất task và đủ điều kiện chuyển `review`.
3. Script lấy dòng `Mở khoá: <đường dẫn>, ...` từ phần phê duyệt đã commit của đúng task, rồi truyền `RUN_PLANNER_ALLOW_PROTECTED_PATHS` riêng cho tiến trình con. Chỉ so khớp file tương đối với gốc repo theo cách viết chuẩn và kiểm đích thực tế, kể cả liên kết hoặc junction. Từ chối cách viết mơ hồ, thư mục, glob và danh sách lỗi. Với lệnh shell, mọi đích ghi được bảo vệ phải xác định được và nằm trong danh sách. Các thao tác khó xác định đích dùng `apply_patch` cho file cụ thể. Giữ nguyên các kiểm tra bắt buộc đối với secret, migration đã commit, golden fixture và biên repo. Chế độ cấp quyền theo file luôn kiểm hash hook. `RUN_PLANNER_ALLOW_PROTECTED=1` tiếp tục dành cho phiên sửa harness được Penn cho phép.
4. Phép kiểm đọc ID, liên kết và trạng thái từ `TASKS.md`, rồi xét checkbox trong mục `Tiêu chí nghiệm thu`. Với `todo` hoặc `doing`, báo lỗi `file:dòng` cho ô `[x]` hoặc `[X]` thiếu hậu tố `(lượt N)` với `N` nguyên dương. Ô review trong `Ghi chú` có vòng đời riêng.
5. Planner chỉ chạy phép thử thư viện khi xác minh phiên bản pnpm hỗ trợ cách thử không thay đổi repo hoặc lockfile. Nếu mới xác minh được metadata hoặc giấy phép, ghi rõ trust policy còn cần kiểm và nêu phương án thay thế. Việc cài vẫn chờ Penn duyệt riêng.

Phạm vi thay đổi nằm trong tầng harness và tài liệu quy trình. Quy tắc phụ thuộc trong `docs/ARCHITECTURE.md` §3 được giữ nguyên.

### Test sẽ viết

- **Unit.** Kiểm một hoặc nhiều file đã duyệt, file bảo vệ ngoài danh sách, sai chữ hoa/thường, dấu gạch chéo ngược, `../`, liên kết và danh sách lỗi. Kiểm cả các quy tắc chặn secret và thao tác cấm. Với phép kiểm tick, bao phủ `todo`, `doing`, `review`, `done`, hậu tố lượt hợp lệ và sai định dạng, checkbox review, LF/CRLF và thông báo lỗi có vị trí.
- **Tích hợp.** Gọi guard qua tiến trình riêng và loader thật cho `apply_patch` và shell. Kiểm hash từ chối khi hook đổi, kể cả khi phiên có quyền theo file. Dùng Codex giả để kiểm hai chế độ, thiếu phê duyệt, sai lượt review, mã thoát và việc cô lập biến môi trường. Nếu được duyệt, mô phỏng môi trường Git của hook và kiểm rằng cấu hình, ref và index ngoài fixture giữ nguyên.
- **Chạy mẫu.** Sau khi Penn trust repo thử và duyệt cấu hình hook mới, chạy Codex thật ở chế độ `sua` trên task mẫu cô lập. Kiểm đúng ý review được tick, có ghi commit và các ô nghiệm thu của task còn dở vẫn trống. Giới hạn ca thử ở commit cục bộ. Sau đó dùng lệnh `echo` vô hại có cụm từ cấm để xác nhận hook chặn khi chạy không có cờ bỏ qua trust. Ghi kết quả vào Ghi chú.
- **Hồi quy và bảo mật.** Chạy `pnpm check`, `pnpm test:e2e` trên `iphone-14-pro-max` và `desktop`, với axe theo bộ test hiện có. Quét theo `docs/SECURITY.md` và giao `security-reviewer` soát diff trước khi chuyển `review`.

### Rủi ro và điểm chưa rõ

- `guard-bash` kiểm lệnh theo chữ. Chỉ áp dụng quyền theo file khi xác định được toàn bộ đích ghi và kiểm bằng các ca hồi quy cho cả lệnh đơn và lệnh có nhiều đích.
- Dòng mở khoá nhầm mục hoặc biến môi trường tồn tại qua lượt sau có thể cấp quyền sai task. Ràng buộc vào phần duyệt đã commit của đúng task, và đặt biến riêng cho mỗi lần chạy.
- `hooks.test.mjs` và `guards.test.mjs` gọi Git trong fixture với môi trường kế thừa. Khi hook chạy từ worktree phụ, biến định vị Git có thể khiến lệnh tạo repo hoặc sửa `core.worktree` tác động vào repo đang làm việc. Nếu Penn duyệt, tách môi trường của Git trong fixture và thêm ca hồi quy. Dùng checkout gốc để commit và push trong khi chờ.
- Việc đổi hook cần Penn duyệt lại cấu hình trên máy. Ghi kết quả từ ca chạy thật trước khi tick nghiệm thu về trust.

### Cần Penn cho phép

- Xác nhận phạm vi sửa harness theo luật 3 sau khi duyệt plan và mở phiên triển khai có quyền tương ứng. Khi cấu hình hook đã được sinh lại, Penn tự duyệt hook qua `/hooks` trước ca thử.
- Plan dùng các thư viện, schema và binding hiện có.

### Câu hỏi cho Penn

1. Penn duyệt plan và phạm vi sửa harness nêu trên chứ? Mặc định đề xuất chỉ mở đúng file ghi trong phần duyệt của task, dùng `apply_patch` khi shell khó xác định đích ghi.
2. Penn có đồng ý sửa luôn việc test fixture kế thừa biến Git không? Mặc định đề xuất đưa vào T47 vì lỗi này ảnh hưởng trực tiếp đến kiểm tra tự động khi commit hoặc push từ worktree.
3. Penn có đồng ý chạy mẫu `sua` trong repo thử cô lập, chỉ commit cục bộ, và duyệt lại hook trước ca chạy thật không? Đây là phương án thử mặc định.
