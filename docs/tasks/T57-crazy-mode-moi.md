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
- [x] Số ngày hỗ trợ theo từng cự ly đúng spec §4.2.
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- E2E `crazy-mode.spec.ts` ở hai profile.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.

### Quyết định kỹ thuật (2026-12-13)

- Claude tự code vì Codex hết credit. Phần chung ở `CrazyParts.tsx`; biểu đồ tuần, danh sách ngày và chi tiết bài dùng lại `SavedPlanSchedule`, kết quả quy tắc dùng lại `PlanCheckResult`.
- Số ngày hỗ trợ lấy từ `setup.limits` của API, có e2e cho cận trên của bốn cự ly và nhánh dưới 7 ngày.
- Ngày race chọn bằng lịch chung, khoá tới hết hôm nay theo giờ Việt Nam. Chọn lại đúng ngày cũ giữ nguyên lựa chọn mốc và mức mục tiêu.
- Bài không có pace ghi "tối đa" ở cả danh sách và chi tiết bài.
- `Segmented` đổi sang kiểu nền xám, ô chọn màu thẻ theo Figma. Thân `Sheet` nhận focus để cuộn được bằng bàn phím.
- Khác Figma có chủ ý: không có VO2 max, câu "lên đồng hồ", khoảng "7–42 ngày" chung; nút là "Lưu bản nháp" vì kích hoạt ở màn kiểm tra.
- Giữ `HeroCard`, `ScheduleRow`, `CapsuleBarChart` trong `packages/ui`: app không còn dùng nhưng trang `/dev/ui` và test của nó còn dùng. Dọn ở task riêng nếu cần.
- `security-reviewer`: đạt, 2 điểm Low đã sửa.
- 2026-12-13: CI lượt đầu đỏ ở `plans.spec.ts` "thẻ plan dùng một lần tải…" (iPhone). Trace: danh sách ở màn Cài đặt tải xong đúng lúc bấm, nút "Đăng xuất" bị đẩy xuống nên cú bấm trượt, không có request đăng xuất. Màn này có từ T54, T57 không sửa. Đã cho test chờ hết "Đang tải…" trước khi bấm; chạy lặp 5 lần trên mỗi profile đều xanh. Việc nút dịch chỗ khi tải xong vẫn còn trong app.
