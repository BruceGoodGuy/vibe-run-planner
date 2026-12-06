# T28 · Hộp thư đề xuất

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | proposals, web |
| Phụ thuộc | T16, T23 |
| Nhãn | — |
| Màn hình mẫu | [`MAiReview`](../../design/screens/MAiReview.html), [`MProposal`](../../design/screens/MProposal.html), [`AiReview`](../../design/screens/AiReview.html) |
| Spec | spec §0, §7 |

## Mục tiêu
Mọi thay đổi plan là đề xuất, duyệt mới áp dụng.

## Phạm vi
- Danh sách đề xuất, chi tiết (trước/sau, lý do, kết quả validator)
- Duyệt → áp dụng + đẩy intervals.icu; Từ chối; Yêu cầu sửa
- Badge số đề xuất chờ duyệt trên tab

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Đề xuất không qua validator thì không có nút Duyệt
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E 2 profile

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
