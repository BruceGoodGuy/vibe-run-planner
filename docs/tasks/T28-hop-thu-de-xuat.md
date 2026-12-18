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
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

- 2026-12-18 Penn duyệt mọi plan, cho tự làm và merge khi CI xanh.
- API: `GET /api/proposals`, `POST /api/proposals/:id/approve`, `POST /api/proposals/:id/reject`.
  Duyệt đi qua đúng đường sửa bài của plan (`saveWorkout`): validator chạy lại; plan đã đổi sau khi
  tạo đề xuất thì báo "Plan đã đổi" (409), không áp dụng. Áp dụng vào plan đang chạy thì đẩy lịch
  sang intervals.icu như khi sửa bài.
- Không cần migration: bảng `proposals` có sẵn.
- Đề xuất có `validation` không đọc được hoặc không đạt quy tắc Chặn: không có nút Duyệt, chỉ Từ chối.
- Hiện chỉ có một loại đề xuất (đau 2 buổi → chạy nhẹ, T22). Loại lạ hiện "chưa đọc được", chỉ từ chối.
- Quyết định (AI): chưa làm "Yêu cầu sửa / Yêu cầu AI chỉnh plan" (ô nhập ở MAiReview). Đề xuất do
  AI tạo cần bộ sinh tính lại số theo spec §0 (AI không sinh số), nên cần task riêng; nút không hiện.
- Badge số đề xuất chờ duyệt trên tab "Đề xuất" (tab đã bật).
- Seed e2e `POST /api/__test__/pain-proposal`: plan đang chạy + 2 buổi đau đầu gối qua service thật.
