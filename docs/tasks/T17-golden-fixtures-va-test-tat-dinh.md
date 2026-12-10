# T17 · Golden fixtures và test tất định

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | test-fixtures |
| Phụ thuộc | T15, T16 |
| Nhãn | `science` |
| Màn hình mẫu | — |
| Spec | spec §8 |

## Mục tiêu
Khoá hành vi engine bằng 12 hồ sơ mẫu và test property.

## Phạm vi
- 12 hồ sơ theo spec §8 kèm plan kỳ vọng (JSON)
- `pnpm test:golden`; lệnh cập nhật fixture có xác nhận
- fast-check: mọi plan sinh ra qua V01–V15; chạy 2 lần so khớp từng byte
- Đổi phạm vi (Penn duyệt ngày 2026-12-10, gộp từ review T15): refactor engine không đổi hành vi.
  - `scheduleWeeks` (`packages/domain/src/plan/schedule-weeks.ts`) nhận một object có tên trường thay cho 8 tham số theo vị trí (`pace` và `hr` cùng nullable, dễ truyền nhầm).
  - `validatePlan` nhận discriminated union `{ kind: 'crazy' | 'standard', plan, snapshot }`, bỏ khoảng 9 chỗ rẽ nhánh bằng `'branch' in plan` / `'benchmarkChoice' in snapshot` trong `validate-plan.ts`; cập nhật service ở worker.
  - Điều kiện: golden Crazy và plan thường trùng từng byte, `ENGINE_VERSION` giữ nguyên. `science-checker` chỉ xác nhận output không đổi.

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Đổi engine mà không tăng `ENGINE_VERSION` thì test đỏ
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Như phạm vi

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T01 (2026-12-06, Penn duyệt)
- Siết `.dependency-cruiser.cjs`: hiện luật `domain-is-pure` bỏ qua mọi file test, nên `packages/domain/**/*.test.ts` import `db`/`adapters` vẫn qua. Thêm luật riêng cho test của domain: chỉ được import chính `domain`, `vitest` và `@run-planner/test-fixtures`. Sửa luôn comment "luật tất định cho test do ESLint lo" (sai: ESLint bỏ qua `*.test.ts` của domain). Có test chứng minh: một file test domain import `db` làm `pnpm check` đỏ.
