# T73 · Huỷ và xoá plan, gỡ bài khỏi intervals.icu

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | plans (route, service, repo), web/features/plans |
| Phụ thuộc | T18, T19 |
| Nhãn | security |
| Màn hình mẫu | — (ConfirmDialog của `packages/ui`) |
| Spec | — |

## Mục tiêu
Penn (2026-12-18): "Không xóa plan được à?" và "tôi muốn hủy plan. Nếu giữa chừng chấn thương thì phải cho hủy plan và xóa hết trong intervals.icu".

## Phạm vi
- `POST /api/plans/:id/cancel`: plan đang áp dụng chuyển vào Lưu trữ, rồi kích lượt gửi. Lượt gửi đã có sẵn cơ chế gỡ bài của plan không còn áp dụng, từ hôm nay trở đi, khỏi intervals.icu. Bài đã qua giữ nguyên làm lịch sử.
- `DELETE /api/plans/:id`: xoá plan bản nháp hoặc lưu trữ cùng bài tập (FK cascade). Plan đang áp dụng trả `plan_active`. Bài từ hôm nay còn có thể nằm trên intervals.icu (có mã sự kiện hoặc đã thử gửi) thì trả `plan_pushing`, để không bỏ lại bài mồ côi.
- Màn plan: nút "Huỷ plan" (đang áp dụng) và "Xoá plan" (nháp, lưu trữ), đều qua hộp xác nhận. Trên iPhone nằm trong menu "Tuỳ chọn plan".

## Ngoài phạm vi
- Gỡ bài khi key intervals.icu bị từ chối (`unauthorized`): lượt gửi đã chặn các bài này, nên plan sẽ không xoá được cho tới khi key hợp lệ. Ghi lại để làm sau nếu gặp.

## Tiêu chí nghiệm thu
- [x] Huỷ rồi xoá qua Worker và D1; không xoá plan đang áp dụng, plan của người khác, plan còn bài trên intervals.icu; kiểm Origin.
- [x] E2E: huỷ rồi xoá trên iphone-14-pro-max và desktop.

## Ghi chú
- 2026-12-18: Penn duyệt mọi plan (quyền đứng). Quy tắc dời ngày bài tập giữ nguyên ("ok, chấp nhận").
- security-reviewer: PASS. Đã sửa Low: hộp xoá nói bài đã qua vẫn còn trên intervals.icu; thêm test Origin cho DELETE.
