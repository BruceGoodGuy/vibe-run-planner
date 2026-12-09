# T36 · Siết harness sau review T33

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | công cụ (`AGENTS.md`, `docs/`, `eslint`, `scripts/`) |
| Phụ thuộc | T35 |
| Nhãn | — |
| Màn hình mẫu | — |
| Spec | `AGENTS.md` luật 4, `docs/WORKFLOW.md` |

## Mục tiêu
Chặn bằng công cụ, hoặc ghi rõ thành luật, những chỗ Codex làm lệch quy ước trong PR #18 (T33), để lần sau agent nào làm cũng không lặp lại.

## Phạm vi
- Lint chặn import `node:*` (và `/// <reference types="node" />`) trong toàn bộ `packages/domain`, kể cả file test. Fixture của domain là file `.ts` có kiểu trong package, không đọc `docs/` (ghi vào `docs/TESTING.md`).
- `pnpm check` báo lỗi khi có file nhị phân mới quá ngưỡng dung lượng. `AGENTS.md` ghi rõ: ảnh bằng chứng phải cắt và nén.
- `AGENTS.md`: mô tả commit viết tiếng Việt.
- `docs/tasks/_TEMPLATE.md` và `docs/WORKFLOW.md`:
  - đổi phạm vi thì thêm dòng "Đổi phạm vi (Penn duyệt ngày …)", không viết đè Mục tiêu hay Phạm vi;
  - mẫu "### Penn duyệt lượt N ngày …" cho task duyệt nhiều lượt;
  - "_Claude điền khi làm._" đổi thành "_Agent điền khi làm._".
- `docs/WORKFLOW.md` bước 7: rà các ghi chú "chỉ cần nếu…" ở task hoặc spec liên quan mà quyết định vừa chốt làm thừa ra.
- `docs/AGENT-NOTES.md`: khi bị chặn vì cần Penn làm tay, mở đầu tin nhắn bằng "CHỜ PENN:" kèm ước lượng khối lượng việc.
- Đồng bộ trạng thái T35 sang `done` (PR #17 đã merge).

## Ngoài phạm vi
- Sửa code T33 (Codex sửa trên PR #18).
- Bắt agent dán nguyên văn đầu ra của reviewer vào Ghi chú.

## Tiêu chí nghiệm thu
- [x] File trong `packages/domain` (kể cả test) import `node:fs` thì `pnpm lint` đỏ.
- [x] Thêm một file nhị phân quá ngưỡng thì `pnpm check` đỏ, kèm thông báo cách xử lý.
- [x] `AGENTS.md`, `_TEMPLATE.md`, `WORKFLOW.md`, `AGENT-NOTES.md`, `TESTING.md` có các luật trong Phạm vi; `pnpm harness:check` xanh.
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Unit test cho script kiểm dung lượng file nhị phân.

## Ghi chú
_Agent điền khi làm._

- Tạo 2026-12-09 từ review PR #18 (code-reviewer, mục "Quan sát về harness"). Penn duyệt tạo task: "duyệt theo đề xuất cả 2, tạo T36".

### Penn duyệt lượt 1 ngày 2026-12-09
- "duyệt theo đề xuất, làm T36": ngưỡng nhị phân 500 KB mỗi file, 3 MB mỗi nhánh (so với `origin/main`; không có `origin/main` thì cảnh báo và cho qua); cho phép sửa `AGENTS.md`, `docs/WORKFLOW.md`, template task, `package.json` trong phạm vi task.
- Quyết định cho T33 cùng lúc (Penn 2026-12-09): trên 35°C giữ mức cộng của 35°C kèm `RACE_HEAT_OUTSIDE_MODEL`; nén 120 PNG và merge PR #18 bằng squash. Codex ghi vào Ghi chú T33.

### Kết quả review ngày 2026-12-09
- security-reviewer ĐẠT, code-reviewer không có mục phải sửa. Đã sửa: danh sách module Node lấy từ `builtinModules` (chặn cả `module`/`createRequire`, `zlib`...); kiểm dung lượng xét thêm đuôi file nhị phân, bỏ qua thư mục và symlink, gợi ý `git fetch`; test CLI; test lint không ghi file tạm; `CHỜ PENN:` chỉ để ở `AGENT-NOTES.md`; đổi "_Claude điền khi làm" ở các task cũ (trừ T33 đang mở PR #18).
- Giới hạn còn lại: CI (`ci.yml`) clone nông nên kiểm dung lượng chỉ cảnh báo trên CI; muốn chặn cả CI thì thêm `fetch-depth: 0` (sửa `.github/`, cần Penn duyệt). `import('node:fs')` động chưa bị lint bắt (typecheck vẫn chặn vì `types: []`).
