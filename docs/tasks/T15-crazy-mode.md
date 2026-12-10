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
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt ngày 2026-12-10

- Plan: [T15/plan.md](T15/plan.md). Penn: "duyệt", đồng ý mọi mặc định (10 câu), cho sửa spec (§4.2 mới, §8 21 → 22 ngày) và tăng `ENGINE_VERSION` 7 → 8.
- Đổi tiêu chí nghiệm thu (mặc định 1): "tái tạo đúng cấu trúc ví dụ canvas, số theo spec" thay cho km tuần 44/38/24, vì ví dụ canvas trái §4.1 và V09.
- Làm sau T16 lượt 1. Hai lượt, một PR; lượt 2 chờ Penn duyệt kết quả lượt 1.

