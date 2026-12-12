# T26 · Plan: xem, tạo, import, sửa bài

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | plans, web |
| Phụ thuộc | T16, T15 |
| Nhãn | — |
| Màn hình mẫu | [`MPlan`](../../design/screens/MPlan.html), [`MPlans`](../../design/screens/MPlans.html), [`MPlanWizard`](../../design/screens/MPlanWizard.html), [`MPlanImport`](../../design/screens/MPlanImport.html), [`MWorkoutEdit`](../../design/screens/MWorkoutEdit.html), [`Plan`](../../design/screens/Plan.html), [`Plans`](../../design/screens/Plans.html), [`PlanWizard`](../../design/screens/PlanWizard.html), [`PlanImport`](../../design/screens/PlanImport.html) |
| Spec | spec §4, §7 |

## Mục tiêu
Quản lý plan đầy đủ.

## Phạm vi
- Danh sách plan, plan theo tuần (hàng lưới, tuần này tô lime)
- Wizard tạo plan thường (dùng engine, hiện kiểm tra mục tiêu)
- Import JSON `runplanner.plan/v1` (Zod, giới hạn 256 KB) qua validator
- Sửa một bài (chạy lại validator)

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Plan import vi phạm quy tắc Chặn không kích hoạt được
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E 2 profile
- Unit test schema import

## Ghi chú
### Claude duyệt thay Penn ngày 2026-12-12 (Penn uỷ quyền)

1. V13 phát lại từ snapshot gồm cả chỉ dẫn import hoặc sửa. Spec §0 đã định nghĩa snapshot là toàn bộ đầu vào.
2. Import v1 dùng mốc hợp lệ, bắt đầu hôm nay, tối đa 182 ngày, nhận chỉ dẫn theo vùng và từ chối trường ngoài schema.
3. Khi đầu vào đổi, phải xem lại nháp. Khi sửa plan đang áp dụng, giữ mốc lịch sử của snapshot và kiểm lại điều kiện an toàn hiện hành.
4. Kích hoạt thủ công. Có thể dời một bài trong cùng tuần và giai đoạn. Xếp hàng, tạm dừng, sửa hàng loạt và xoá bài ngoài T26.

- Lượt 1 tạo, lưu, xem và kích hoạt plan từ engine, gồm Crazy.
- Lượt 2 import JSON và phát lại từ chỉ dẫn import.
- Lượt 3 sửa từng bài, phát lại từ chỉ dẫn sửa và kiểm khi ghi.

- Lượt 2 nhận trực tiếp JSON `runplanner.plan/v1` qua API import. Worker xác thực phiên trước khi đọc, đếm tối đa 256 KiB UTF-8 theo luồng và báo tối đa 20 lỗi theo vị trí. Giới hạn mỗi bài 24 nút và 60 bước sau khi bung lặp. Giới hạn toàn plan 3.000 bước.
- Import chỉ dùng mốc hợp lệ, PAR-Q âm, có mốc nhịp tim, lịch rảnh và km nền. Ngày bắt đầu bằng hôm nay, race khớp hồ sơ và cách tối đa 182 ngày. Tuần theo lịch thứ Hai–Chủ nhật của engine. Bài easy trên 90 phút cũng được tính là bài nặng.
- Worker tính pace, thời lượng hoặc quãng đường còn thiếu, tải, mục tiêu và trace. V13 phát lại từ snapshot có phiên bản riêng chứa đầu vào T11 và JSON đã parse. Dùng chung điều kiện ghi ở D1 và lưu qua `If-Match` cùng `Idempotency-Key`. API lưu được nháp có quy tắc Chặn. UI tắt lưu khi có Chặn và API kiểm lại khi kích hoạt.

### Để Penn xem lại

- Thay trạng thái xếp hàng bằng bản nháp. Xác nhận thủ công khi thay plan đang áp dụng.
- Wizard dùng bốn cự ly của engine, lịch rảnh và gym từ hồ sơ. Các mức thời gian mục tiêu do engine tính.
- Trạng thái đồng hồ là “Chưa hỗ trợ đồng bộ đồng hồ”. Ngày đã qua hiển thị “Chưa đối chiếu buổi chạy”.
- Điểm vào import và sửa bài sẽ có ở lượt 2 và lượt 3.
- Bảng desktop mở hàng tuần để xem các bài. Cột xem trước của wizard hiện sau khi tính lịch. Nút kích hoạt nằm sau các quy tắc kiểm tra.
- Worker giới hạn plan thường trong 366 ngày để giới hạn thời gian sinh lịch và kích thước dữ liệu lưu.
- Prompt import chỉ chứa hướng dẫn và ví dụ giả, không kèm dữ liệu cá nhân hay thể lực. Từ chối trường ngoài schema. Màn import không có nút nhờ AI của app.
- Race quá gần cho lịch thường dẫn sang Crazy. Trần 3.000 bước sau bung lặp giữ dữ liệu lưu dưới giới hạn hàng D1.
- `Xem lại bản nháp` mở lại JSON đã lưu để kiểm tra và lưu một bản nháp mới.
- Tuần có bài T hoặc I rất ngắn trong import vẫn có thể được tính là tuần chất lượng, nên cộng phần tiến bộ vào mục tiêu (trần 2% của V12 vẫn giữ). Spec chưa có mức tối thiểu cho bài import. Cần Penn quyết nếu muốn thêm ngưỡng.
- Trần chạy dài 150 phút (HM) và 180 phút (marathon) là quy tắc của bộ sinh lịch, không nằm trong V01–V15. Bài import dài hơn chỉ bị chặn theo số phút rảnh (V10) và các quy tắc tải.

### Kết quả lượt 2 (Claude review ngày 2026-12-12)

- Review độc lập không thấy đường lách quy tắc Chặn. Import dùng chung cổng kích hoạt với lượt 1, và V13 dựng lại lịch từ snapshot và JSON đã lưu.
- Đã sửa sau review: tên plan và tên bài chặn thêm ngắt dòng Unicode và surrogate lẻ, km tuần trong bảng xem trước còn một số lẻ, nút trên điện thoại rộng hết thẻ, vị trí lỗi viết hoa chữ đầu.
- `pnpm check`: 1.256 test đạt, 1 bỏ qua. Bộ test chạy riêng: 13 đạt. `pnpm test:e2e`: 234 đạt, 4 bỏ qua. `security-scan.sh`: sạch, 58 test đạt.
- Lượt 2 chưa chạy subagent `security-reviewer` và `science-checker`. Claude soát trực tiếp phần bảo mật và quy tắc trong diff.
