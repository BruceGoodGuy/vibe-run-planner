# T15 · Crazy mode

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain, plans |
| Phụ thuộc | T14 |
| Nhãn | `science` |
| Màn hình mẫu | [`MCrazySetup`](../../design/screens/MCrazySetup.html), [`MCrazyTest`](../../design/screens/MCrazyTest.html), [`MCrazyGoal`](../../design/screens/MCrazyGoal.html), [`MCrazyPlan`](../../design/screens/MCrazyPlan.html) |
| Spec | spec §3–4, canvas Crazy mode |

## Mục tiêu
Plan 7–42 ngày: xếp test, tính mục tiêu, lập lịch từng ngày.

## Phạm vi
- Phân nhánh theo số ngày (<7, 7–42, >42) và luật Full marathon
- Xếp ngày test pace, điều kiện hợp lệ; dùng lại test cũ nếu hợp lệ
- Lập lịch theo ví dụ trên canvas; 4 màn `MCrazy*`

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Ví dụ HM 10/01/2027 trên canvas tái tạo đúng km tuần 44/38/24 và các buổi chính
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Golden fixture cho Crazy 7, 22, 42 ngày
- E2E luồng 4 màn trên iPhone

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
