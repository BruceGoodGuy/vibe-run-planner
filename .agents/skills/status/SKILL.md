---
name: status
description: Xem tiến độ task của Run Planner và đồng bộ trạng thái với PR đã merge trên GitHub.
---

> **Ghi chú cho Codex** (sinh từ frontmatter của Claude Code):
> - Chỉ chạy khi Penn gọi tên skill này, không tự kích hoạt.

1. Đọc `docs/tasks/TASKS.md`.
2. Với các task `review`: chạy `gh pr list --state merged --search "head:task/<ID>"`. PR đã merge thì đổi task thành `done`.
3. Báo Penn ngắn gọn:
   - số task theo từng trạng thái, theo giai đoạn M0–M7;
   - task đang làm hoặc đang chờ review (kèm link PR);
   - 3 task có thể làm tiếp (đã đủ phụ thuộc);
   - các mục "Việc còn mở cần xác nhận" chưa tick.
