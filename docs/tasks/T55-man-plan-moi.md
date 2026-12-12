# T55 · Màn Plan: danh sách, chi tiết, kiểm tra, nhập, sửa bài

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/plans |
| Phụ thuộc | T53 |
| Nhãn | ui |
| Màn hình mẫu | Figma P1, P2, P3, P5, T2, T3, OSTEP, ONAME, W2, W3, W4 |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Các màn Plan hiện có theo giao diện mới.

## Phạm vi
- Danh sách plan, chi tiết plan, kiểm tra plan, nhập plan, sửa bài và sửa bước.

## Ngoài phạm vi
- Đổi engine, API, schema.
- Phần Figma có mà app chưa có: ẩn khỏi màn, xem Ghi chú của T52.

## Tiêu chí nghiệm thu
- [ ] Giữ đủ hành vi và cảnh báo hiện có.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E `plans.spec.ts`, `plan-check.spec.ts` ở hai profile.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.
