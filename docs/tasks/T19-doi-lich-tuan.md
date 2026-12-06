# T19 · Đổi lịch tuần

| | |
|---|---|
| Giai đoạn | M4 · Đồng bộ |
| Module | plans |
| Phụ thuộc | T18, T16 |
| Nhãn | — |
| Màn hình mẫu | [`MReschedule`](../../design/screens/MReschedule.html) |
| Spec | spec §4, §7 |

## Mục tiêu
Kéo, đổi chỗ, đánh dấu ngày bận; mọi thay đổi chạy lại bộ kiểm tra.

## Phạm vi
- Màn `MReschedule` (tương tác ↑ ↓, dời bài, ngày bận, hoàn tác)
- Chạy `validatePlan` sau mỗi thay đổi, hiện cảnh báo trước khi lưu
- Lưu xong thì đẩy lại tuần lên intervals.icu

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Không lưu được nếu vi phạm quy tắc Chặn
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E trên iPhone: dời bài, hoàn tác, lưu

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
