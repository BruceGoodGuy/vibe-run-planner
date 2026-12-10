# T16 · Bộ kiểm tra V01–V15 và màn Kiểm tra plan

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain, engine |
| Phụ thuộc | T14 |
| Nhãn | `science` |
| Màn hình mẫu | [`MPlanCheck`](../../design/screens/MPlanCheck.html) |
| Spec | spec §7, §10 |

## Mục tiêu
Mọi plan và mọi đề xuất đều qua 15 quy tắc; kết quả hiện minh bạch.

## Phạm vi
- Hàm `validatePlan` trả kết quả từng quy tắc: giá trị, ngưỡng, nguồn, mức bằng chứng, chặn/cảnh báo
- Màn `MPlanCheck`; nút Duyệt bị khoá khi có quy tắc Chặn không đạt
- Mục "Vì sao có bài này" trong chi tiết buổi đọc từ `trace`

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Plan cố ý vi phạm từng quy tắc đều bị bắt đúng mã
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test 15 quy tắc, mỗi quy tắc có ca đạt và ca vi phạm

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt ngày 2026-12-10

- Plan: [T16/plan.md](T16/plan.md). Penn: "duyệt", đồng ý mọi mặc định (11 câu), cho sửa spec §7 và tăng `ENGINE_VERSION` nếu property test bắt lỗi bộ sinh.
- Hai lượt trên cùng nhánh và PR. Lượt 1: contracts + domain + science-checker. Lượt 2 (worker, web, e2e) chỉ làm sau khi Penn duyệt kết quả lượt 1.

