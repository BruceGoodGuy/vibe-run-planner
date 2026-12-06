# T25 · Hôm nay và mức sẵn sàng

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | readiness, web |
| Phụ thuộc | T11, T18, T20 |
| Nhãn | `science` |
| Màn hình mẫu | [`MToday`](../../design/screens/MToday.html), [`Main`](../../design/screens/Main.html) |
| Spec | spec §5 |

## Mục tiêu
Màn mở app: sẵn sàng, bài hôm nay, tuần này, việc cần làm.

## Phạm vi
- Điểm sẵn sàng (quy tắc app, ghi rõ) từ ngủ, HRV so với nền, nhịp tim nghỉ, Body Battery
- Đề xuất đổi bài theo HRV/đau (spec §5) qua luồng đề xuất
- Hero bài hôm nay, biểu đồ tuần, nhắc check-in

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Khớp canvas `MToday` và `Main`
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- E2E 2 profile; unit test điểm sẵn sàng

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
