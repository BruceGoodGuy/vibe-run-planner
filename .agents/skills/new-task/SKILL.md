---
name: new-task
description: Tạo file task mới theo mẫu khi Penn muốn thêm tính năng hoặc phát sinh việc ngoài danh sách.
---

> **Ghi chú cho Codex** (sinh từ frontmatter của Claude Code):
> - Chỉ chạy khi Penn gọi tên skill này, không tự kích hoạt.
> - Đối số (`$ARGUMENTS`): `<mô tả việc cần làm>`. Lấy từ tin nhắn của Penn; không có thì coi là rỗng.

Tạo task mới cho: $ARGUMENTS

1. Đọc `docs/tasks/TASKS.md` để lấy ID tiếp theo, và `docs/tasks/_TEMPLATE.md`.
2. Đọc `docs/ARCHITECTURE.md` để xác định module; xác định task phụ thuộc và mục spec liên quan.
3. Nếu việc quá lớn (hơn khoảng 1 ngày làm), tách thành nhiều task.
4. Viết bản nháp file task (tiêu chí nghiệm thu đo được, test bắt buộc) và đưa Penn xem. **Chỉ tạo file và thêm dòng vào `TASKS.md` sau khi Penn đồng ý.**
