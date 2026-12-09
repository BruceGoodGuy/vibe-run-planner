---
name: review-science
description: Kiểm tra toàn bộ engine, phân tích và AI của Run Planner so với docs/plan-engine-spec.md, không phụ thuộc task.
---

> **Ghi chú cho Codex** (sinh từ frontmatter của Claude Code):
> - Chỉ chạy khi Penn gọi tên skill này, không tự kích hoạt.
> - Giao toàn bộ việc này cho subagent `science-checker` (`.codex/agents/science-checker.toml`).

Kiểm tra toàn bộ `packages/domain`, module `analysis` và `insights` (không chỉ diff) so với `docs/plan-engine-spec.md`. Chạy `pnpm test:golden`. Trả về báo cáo theo mẫu của bạn, kèm danh sách quy tắc V01–V15 đã có test và chưa có test.
