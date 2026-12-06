# T26 · Plan: xem, tạo, import, sửa bài

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | plans, web |
| Phụ thuộc | T16, T15 |
| Nhãn | — |
| Màn hình mẫu | [`MPlan`](../../design/screens/MPlan.html), [`MPlans`](../../design/screens/MPlans.html), [`MPlanWizard`](../../design/screens/MPlanWizard.html), [`MPlanImport`](../../design/screens/MPlanImport.html), [`MWorkoutEdit`](../../design/screens/MWorkoutEdit.html), [`Plan`](../../design/screens/Plan.html), [`Plans`](../../design/screens/Plans.html), [`PlanWizard`](../../design/screens/PlanWizard.html), [`PlanImport`](../../design/screens/PlanImport.html) |
| Spec | spec §4, §7 |

## Mục tiêu
Quản lý plan đầy đủ.

## Phạm vi
- Danh sách plan, plan theo tuần (hàng lưới, tuần này tô lime)
- Wizard tạo plan thường (dùng engine, hiện kiểm tra mục tiêu)
- Import JSON `runplanner.plan/v1` (Zod, giới hạn 256 KB) qua validator
- Sửa một bài (chạy lại validator)

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Plan import vi phạm quy tắc Chặn không kích hoạt được
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E 2 profile
- Unit test schema import

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
