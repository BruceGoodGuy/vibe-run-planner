# T57 · Crazy mode theo giao diện mới

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/plans |
| Phụ thuộc | T53 |
| Nhãn | ui |
| Màn hình mẫu | Figma M1, M2, M3 |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Các màn Crazy mode theo Figma.

## Phạm vi
- Nhập race, test, mục tiêu, plan từng ngày.

## Ngoài phạm vi
- Đổi engine, API, schema.
- Phần Figma có mà app chưa có: ẩn khỏi màn, xem Ghi chú của T52.

## Tiêu chí nghiệm thu
- [ ] Số ngày hỗ trợ theo từng cự ly đúng spec §4.2.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E `crazy-mode.spec.ts` ở hai profile.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.
