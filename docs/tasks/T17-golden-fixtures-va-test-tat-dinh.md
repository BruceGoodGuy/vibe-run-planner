# T17 · Golden fixtures và test tất định

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | test-fixtures |
| Phụ thuộc | T15, T16 |
| Nhãn | `science` |
| Màn hình mẫu | — |
| Spec | spec §8 |

## Mục tiêu
Khoá hành vi engine bằng 12 hồ sơ mẫu và test property.

## Phạm vi
- 12 hồ sơ theo spec §8 kèm plan kỳ vọng (JSON)
- `pnpm test:golden`; lệnh cập nhật fixture có xác nhận
- fast-check: mọi plan sinh ra qua V01–V15; chạy 2 lần so khớp từng byte

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Đổi engine mà không tăng `ENGINE_VERSION` thì test đỏ
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Như phạm vi

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
