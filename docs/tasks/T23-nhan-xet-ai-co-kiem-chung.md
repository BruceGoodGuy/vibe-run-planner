# T23 · Nhận xét AI có kiểm chứng

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | insights, adapters/ai |
| Phụ thuộc | T20, T21 |
| Nhãn | `science`, `security` |
| Màn hình mẫu | [`MWorkout`](../../design/screens/MWorkout.html) |
| Spec | spec §11.4, SECURITY §1 |

## Mục tiêu
AI viết nhận xét, nhưng chỉ câu có dẫn chứng khớp số liệu mới được hiện.

## Phạm vi
- AI SDK qua Cloudflare AI Gateway; schema output Zod `{ claims: [{ text, evidence[], kind }] }`
- Prompt tách chỉ dẫn và dữ liệu; không gửi GPS
- Bộ kiểm chứng: metric_id tồn tại, giá trị khớp ±1 đơn vị hiển thị, mọi số trong text có trong evidence, loại `du_doan`
- Lưu prompt, model, output gốc, kết quả kiểm

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Câu có số sai hoặc dự đoán bị loại và hiện lý do loại
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test bộ kiểm chứng với 10 ca (đúng, sai số, thiếu evidence, dự đoán, prompt injection)
- Fake AI adapter trong e2e

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
