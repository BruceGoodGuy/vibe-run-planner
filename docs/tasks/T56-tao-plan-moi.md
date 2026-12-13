# T56 · Tạo plan 4 bước và dữ liệu lập plan

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/plans, web/features/profile |
| Phụ thuộc | T53 |
| Nhãn | ui |
| Màn hình mẫu | Figma C0–C5, P4, P4B, A3, U2, W5, WPROF |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Luồng tạo plan từng bước theo Figma, dùng đúng dữ liệu engine cần.

## Phạm vi
- Bốn bước: mục tiêu, ngày chạy, gym, xem lại; màn đang tạo plan.
- Dữ liệu lập plan và thiết lập lần đầu, gồm đau, chấn thương và PAR-Q+.

## Ngoài phạm vi
- Đổi engine, API, schema.
- Phần Figma có mà app chưa có: ẩn khỏi màn, xem Ghi chú của T52.

## Tiêu chí nghiệm thu
- [ ] Không bỏ mục bắt buộc nào của spec §1.1.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E `profile.spec.ts` và luồng tạo plan ở hai profile.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.

### Ghi chú từ T53 (2026-12-12)
- Figma OMIN chọn thời gian bằng nút − / + với số lớn (mỗi lần 5 phút) và chip, không phải bánh xe. Đổi `DurationField` theo mẫu này. Lời giải thích "Vì sao 120 phút?" chỉ hiện khi có số do engine tính.
