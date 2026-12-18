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
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

- 2026-12-18 Penn: "Duyệt hết… Dùng AI token mẫu đi. Tôi sẽ cung cấp sau". Code đọc key từ `AI_API_KEY`
  (cùng `AI_GATEWAY_ACCOUNT_ID`, `AI_GATEWAY_ID`); thiếu một trong ba thì AI tắt, màn hình báo "chưa
  bật". Test dùng key giả `test-only-placeholder-key`. **Penn cần:** tạo AI Gateway trên Cloudflare,
  đặt ba biến trên (key là secret) và tuỳ chọn `AI_PROVIDER` (mặc định `anthropic/claude-sonnet-5-5`).
- Quyết định (AI): không cài AI SDK. Gọi endpoint tương thích OpenAI của AI Gateway
  (`/compat/chat/completions`) bằng `fetch`, nên không thêm thư viện (luật 3).
- Quyết định (AI): prompt chỉ gồm bảng chỉ số app đã tính (id, nhãn, giá trị). Không gửi tên buổi,
  ghi chú, GPS hay hồ sơ: không có chữ người dùng gõ nào đi vào prompt, nên prompt injection từ dữ
  liệu không có đường vào; bộ kiểm chứng vẫn chặn câu có số lạ.
- Quyết định (AI): câu bị loại vẫn trả về và hiện trong khung "N câu đã bị loại" kèm lý do
  (tiêu chí nghiệm thu). Câu `goi_y` hiện kèm "Gợi ý, không đổi plan".
- Quyết định (AI): chặn chi phí 20 lần gọi AI mỗi người mỗi 24 giờ, và route dùng ngưỡng rate limit
  chặt 10/phút. Đầu ra AI sai dạng: lưu `failed`, không hiện câu nào.
- Thẻ nhận xét đặt ở màn "Đã lưu check-in" vì app chưa có màn chi tiết buổi chạy (MWorkout, T24).
  Component `AiReviewCard` dùng lại được ở T24.
- Lưu prompt, model, `prompt_version`, đầu ra thô (tối đa 16 000 ký tự) và kết quả kiểm vào bảng
  `insights` có sẵn: không cần migration.
- Soát khoa học (FAIL lần 1, đã sửa): số viết liền đơn vị ("20km") từng lọt bước 3; chip dẫn
  chứng nay hiện số app tính, không phải số AI viết; câu viết độ lớn ("thấp hơn 3") khớp dẫn chứng âm.
- Còn mở, AI quyết tạm: §11.4 bước 5 (gợi ý đổi bài) chưa có code nhận biết. Tạm thời `goi_y` chỉ
  hiện kèm nhãn "Gợi ý, không đổi plan" và prompt cấm đổi plan; đổi bài thật phải qua đề xuất §7
  (T28). Mọi `du_doan` đều bị loại, chặt hơn spec (spec cho phép dự đoán theo công thức mục 3).
  AI chỉ nhận chỉ số của buổi và phần so 8 tuần, chưa nhận hồ sơ plan và §11.3 (spec ghi "chỉ gồm").
- Soát bảo mật (PASS): lượt gọi AI lỗi nay cũng lưu dòng `failed` để trần 20 lượt/ngày đếm được.
  Kiểm trần và lưu chưa nguyên tử; rate limit 10/phút chặn phần còn lại. **Penn nên** tắt lưu log
  prompt trên AI Gateway (prompt có nhịp tim, RPE).
