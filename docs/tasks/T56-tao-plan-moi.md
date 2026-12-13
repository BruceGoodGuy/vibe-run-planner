# T56 · Tạo plan 4 bước và dữ liệu lập plan

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/plans, web/features/profile |
| Phụ thuộc | T53 |
| Nhãn | ui |
| Màn hình mẫu | Figma C0–C5, P4, P4B, A3, U2, W5, WPROF |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Luồng tạo plan từng bước theo Figma, dùng đúng dữ liệu engine cần.

## Phạm vi
- Bốn bước: mục tiêu, ngày chạy, gym, xem lại; màn đang tạo plan.
- Dữ liệu lập plan và thiết lập lần đầu, gồm đau, chấn thương và PAR-Q+.

## Ngoài phạm vi
- Đổi engine, API, schema.
- Phần Figma có mà app chưa có: ẩn khỏi màn, xem Ghi chú của T52.

## Tiêu chí nghiệm thu
- [x] Không bỏ mục bắt buộc nào của spec §1.1.
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- E2E `profile.spec.ts` và luồng tạo plan ở hai profile.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.

### Ghi chú từ T53 (2026-12-12)
- Figma OMIN chọn thời gian bằng nút − / + với số lớn (mỗi lần 5 phút) và chip, không phải bánh xe. Đổi `DurationField` theo mẫu này. Lời giải thích "Vì sao 120 phút?" chỉ hiện khi có số do engine tính.

### Quyết định kỹ thuật

- Ba bước nhập dùng chung `ProfileForm`. Khi sang Dữ liệu lập plan từ bước Xem lại, giữ tên, cự ly và `attemptId` trong bộ nhớ. Xung đột dữ liệu làm mất bản xem trước và khởi tạo lại form từ hồ sơ API mới. Lỗi kết nối khi lưu giữ `saveId` và revision để thử lại.
- Biểu đồ tuần và giai đoạn lấy từ bản xem trước thật. Trong lúc đợi API chỉ có trạng thái đang tính. Lịch race khoá ngày đến hết hôm nay theo giờ Việt Nam, còn giới hạn thời gian chuẩn và gợi ý Crazy lấy từ API.
- Thang đau theo vị trí giữ 0–10. Mức từ 3/10 được xác nhận tại chỗ. Chế độ chạy nhẹ và khuyến cáo hỏi bác sĩ dựa trên kết quả PAR-Q+ của API. Dữ liệu sức khoẻ chỉ gửi trong body và giữ trong bộ nhớ của màn.
- Sửa hồ sơ dùng sheet hoặc drawer. Lịch nằm trên drawer khi mở từ trường ngày, và lỗi lưu giữ nguyên form để sửa hoặc thử lại.
- Sau xung đột khi lưu nháp, wizard khoá form tới khi tải xong hồ sơ mới, để lượt tải không đè lên thay đổi vừa lưu.

### Kết quả kiểm (2026-12-13)

- Codex viết phần chính rồi dừng vì hết credit trước khi commit; Claude rà soát, sửa và kiểm tiếp.
- `security-reviewer`: đạt, 3 điểm Low đã sửa (khoá form khi tải lại, trả test kéo/cuộn bánh xe về bộ chọn giờ, thêm test ngày race đã qua và xung đột khi lưu nháp).
- Khác Figma có chủ ý: không có thời gian mục tiêu, loại bài và km dự kiến từng ngày, gợi ý ngày gym, ô dán key Garmin, các dòng tiến độ khi xếp plan; thang đau 0–10 thay cho 0–5+; thêm tổng leo dốc và tên plan.
