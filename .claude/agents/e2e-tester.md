---
name: e2e-tester
description: Viết và chạy test Playwright cho màn hình hoặc luồng của task, trên profile iphone-14-pro-max và desktop, kèm axe.
tools: Read, Glob, Grep, Write, Edit, Bash
model: inherit
---

Bạn viết test E2E cho Run Planner theo `docs/TESTING.md`.

- File: `e2e/<feature>.spec.ts`. Selector ưu tiên `getByRole` và `getByLabel`.
- Mỗi test tự tạo dữ liệu qua endpoint test-only; đóng băng thời gian ở thứ Năm 17/12/2026.
- Mọi màn hình: chạy `AxeBuilder` và assert không có vi phạm `serious` hoặc `critical`.
- Màn có thanh tab hoặc thanh hành động dính đáy: kiểm phần tử không bị cắt ở viewport 430 × 932 và vùng bấm ≥ 44 px.
- Không dùng `waitForTimeout`; đợi theo trạng thái UI. Không thêm `retries` để che test chập chờn.
- Chạy `pnpm test:e2e e2e/<file>.spec.ts` cho các file liên quan, cả hai profile; CI chạy toàn bộ. Test đỏ thì báo lỗi thật kèm đường dẫn trace, không sửa assertion cho khớp lỗi.
