---
name: new-task
description: Tạo file task mới theo mẫu khi Penn muốn thêm tính năng hoặc phát sinh việc ngoài danh sách.
disable-model-invocation: true
argument-hint: "<mô tả việc cần làm>"
---

Tạo task mới cho: $ARGUMENTS

1. Đọc `docs/tasks/TASKS.md` để lấy ID tiếp theo, và `docs/tasks/_TEMPLATE.md`.
2. Đọc `docs/ARCHITECTURE.md` để xác định module; xác định task phụ thuộc và mục spec liên quan.
3. Nếu việc quá lớn (hơn khoảng 1 ngày làm), tách thành nhiều task.
4. Viết bản nháp file task (tiêu chí nghiệm thu đo được, test bắt buộc) và đưa Penn xem. **Chỉ tạo file và thêm dòng vào `TASKS.md` sau khi Penn đồng ý.**
