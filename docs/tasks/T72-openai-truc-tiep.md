# T72 · Gọi thẳng OpenAI khi chưa có AI Gateway

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | adapters/ai-gateway, worker/lib/env, contracts/worker-env |
| Phụ thuộc | T23 |
| Nhãn | security |
| Màn hình mẫu | — |
| Spec | §11.4 (nhận xét AI được kiểm chứng; không đổi) |

## Mục tiêu
Penn (2026-12-18): "Tôi đã thêm AI_PROVIDER api key cho openAI rồi. tôi không muốn thiết lập ai gateway hiện giờ". Trước đây thiếu `AI_GATEWAY_ACCOUNT_ID`/`AI_GATEWAY_ID` là tắt AI.

## Phạm vi
- Có đủ Gateway: giữ như cũ, mọi nhà cung cấp.
- Chưa có Gateway, có `AI_API_KEY` và `AI_PROVIDER=openai/<model>`: gọi `https://api.openai.com/v1/chat/completions`, model bỏ tiền tố `openai/`.
- Chưa có Gateway và model không phải OpenAI (hoặc chưa đặt): vẫn tắt AI.
- Không đổi secret, binding hay cách kiểm chứng nhận xét.

## Tiêu chí nghiệm thu
- [x] Unit test: chọn chế độ theo biến môi trường; gọi đúng URL và model khi gọi thẳng.

## Ghi chú
- 2026-12-18: Penn duyệt mọi plan (quyền đứng). Model gợi ý: `openai/gpt-4.1-mini` (không phải model suy luận, vì request gửi `max_tokens` và `temperature`).
- Gọi thẳng thì mất log và giới hạn của Gateway; đặt hạn mức chi tiêu trên trang OpenAI.
- security-reviewer: PASS. Low: ghi OpenAI là nơi nhận dữ liệu vào SECURITY.md (đã làm); AI tắt im lặng khi `AI_PROVIDER` sai dạng (để sau).
