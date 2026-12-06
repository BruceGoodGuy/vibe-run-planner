# T12 · VDOT và vùng tập

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain |
| Phụ thuộc | T01 |
| Nhãn | `science` |
| Màn hình mẫu | — |
| Spec | spec §2 |

## Mục tiêu
Từ một mốc thành tích ra VDOT và các vùng pace E/M/T/I/R; từ HRmax/LTHR ra vùng nhịp tim.

## Phạm vi
- Bảng VDOT Daniels dạng hằng số, có test so với bảng gốc tại ít nhất 20 điểm
- Quy mốc về điều kiện chuẩn (nhiệt, leo dốc) theo bảng hiệu chỉnh của app
- Hàm kiểm điều kiện mốc hợp lệ (spec §2.2) trả về danh sách cờ

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Hàm thuần, không I/O; cùng đầu vào ra cùng kết quả
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test bảng VDOT
- Unit test hiệu chỉnh và cờ hợp lệ

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
