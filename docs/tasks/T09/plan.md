# T09 · Kéo dữ liệu Garmin theo lịch

## Hiểu task

Cron 30 phút lấy hoạt động mới, lưu FIT gốc vào R2 và đồng bộ ngủ, HRV, nhịp tim nghỉ theo ngày. Hai lượt chạy lại hoặc chồng nhau phải giữ một bản ghi cho mỗi ID nguồn. Xác nhận dữ liệu mà quyền Garmin của Penn thực sự truy cập được trước khi viết adapter.

## File sẽ tạo hoặc sửa

Sau duyệt lượt 1, adapter Garmin Personal API trong plan ban đầu được thay bằng adapter intervals.icu. Xem [Ghi chú T09](../T09-keo-du-lieu-garmin-theo-lich.md#ghi-chú) và [bảng trường lượt 2](truong-intervals-icu.md).

- `packages/adapters/src/garmin/` — HTTP client, mapping theo bảng trường đã xác minh, tải FIT có giới hạn và test với payload giả.
- `packages/contracts/src/` — DTO trạng thái đồng bộ. Activity chuẩn cần ID ổn định, cự ly theo mét, thời lượng theo giây, UTC và ngày địa phương theo múi giờ đã xác nhận.
- `apps/app/src/worker/modules/sync/` — ports và service điều phối phân trang có giới hạn, ghi dữ liệu theo user và chỉ dời checkpoint sau khi ghi đủ. Trả trạng thái lỗi cho luồng Kết nối.
- `packages/db/src/repositories/training-repo.ts` nếu cần thao tác bổ sung — tận dụng khóa unique của hoạt động, dữ liệu ngày và `sync_state`. Dùng tên object R2 xác định theo user/nguồn/ID để retry an toàn.
- `apps/app/src/worker/index.ts`, cấu hình Worker và env sau duyệt — gắn cron, adapter/KV/R2. Bảo vệ token với AES-GCM và khóa qua secret.

## Test

- Unit adapter với fixture giả đã xác minh: thiếu trường, timestamp/múi giờ, đơn vị, thời lượng moving/elapsed, 401/429, lỗi mạng và FIT vượt 10 MB theo SECURITY.md.
- Integration scheduled handler với adapter giả: hai lượt liên tiếp, chạy chồng nhau, lỗi giữa R2 và D1, phân trang và checkpoint, health replay, cô lập người dùng. Không đưa payload hoặc token vào log.
- Kiểm trạng thái qua API có auth và no-store. Nếu Penn duyệt hiển thị Settings trong T09, thêm E2E iPhone/desktop và axe. Chạy bộ kiểm repo và security review.

## Rủi ro và điểm chưa rõ

- Quyền truy cập, tên trường, refresh, giới hạn gọi API và hỗ trợ tải FIT của tài khoản hiện chưa được xác minh. Ghi bảng khái niệm → trường thật → đơn vị → múi giờ → cách xử lý khi thiếu từ tài liệu đúng loại quyền hoặc payload đã che nhận dạng.
- Không dùng lẫn HRV đêm với HRV tức thời, moving với elapsed, thời điểm sync với ngày đo. Retry không ghi đè bản ghi sức khỏe còn giá trị bằng trường thiếu.
- Schema hiện có cần được kiểm lại xem biểu diễn được lỗi đồng bộ lâu dài và lần thử cuối hay không. T10 giải mã FIT, T29 hoàn thiện màn Kết nối.

## Cần Penn cho phép

- Xác nhận loại quyền Garmin và cung cấp tài liệu hoặc mẫu đã bỏ token, định danh cá nhân. Duyệt riêng cấu hình cron, KV/R2, secret và migration nếu cần lưu trạng thái lỗi hoặc khóa.

## Câu hỏi cho Penn

1. Chọn mức dữ liệu Garmin nào? **Mặc định:** A, chỉ map trường bắt buộc đã xác minh của Personal API cho activity, FIT và sức khỏe. B, thêm các trường tùy chọn như nhịp tim trung bình/tối đa, leo cao, điểm ngủ khi fixture chứng minh có dữ liệu. C, dùng FIT do Penn xuất làm dự phòng cho hoạt động qua T10, chỉ ghi các chỉ số sức khỏe khi có nguồn phù hợp.
2. Hiện lỗi mạng hoặc 401 ở đâu trước T29? **Mặc định:** trả API trạng thái đã xác thực và dùng một mục trạng thái trong Settings hiện có nếu Penn duyệt phần UI; giữ T29 cho màn đầy đủ.
3. Phạm vi tải lần đầu? **Mặc định:** lịch sử hoạt động 12 tuần theo spec §1.1, cửa sổ sức khỏe theo nhu cầu readiness đã duyệt. HRmax 12 tháng cần nguồn riêng đã xác nhận.
