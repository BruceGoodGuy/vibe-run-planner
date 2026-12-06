# T14 · Sinh plan thường

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain, engine |
| Phụ thuộc | T12, T13 |
| Nhãn | `science` |
| Màn hình mẫu | [`MPlanWizard`](../../design/screens/MPlanWizard.html), [`MPlan`](../../design/screens/MPlan.html) |
| Spec | spec §4, §10 |

## Mục tiêu
Từ hồ sơ + race ra plan theo tuần, đúng mọi quy tắc cấu trúc.

## Phạm vi
- Chia giai đoạn theo số tuần; km tuần từ mốc trung bình 4 tuần; tuần hồi phục
- Xếp bài theo ngày rảnh, gym chân, khoảng cách bài nặng
- Mỗi buổi có `purpose` và `trace` (spec §10)
- Taper theo cự ly

## Ngoài phạm vi
- Crazy mode (T15)

## Tiêu chí nghiệm thu
- [ ] Mọi plan sinh ra qua V01–V15 (sau T16)
- [ ] Cùng snapshot ra cùng plan từng byte
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test từng bước
- Golden fixtures (T17)

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
