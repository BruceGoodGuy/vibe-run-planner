# T09 · Kéo dữ liệu Garmin theo lịch

| | |
|---|---|
| Giai đoạn | M2 · Dữ liệu |
| Module | sync, adapters/garmin |
| Phụ thuộc | T08, T05 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | spec §1.1 |

## Mục tiêu
Hoạt động, file FIT và chỉ số sức khoẻ hằng ngày tự về app mỗi 30 phút.

## Phạm vi
- Adapter `garmin` (Personal API) cài đặt `ActivitySource`, `HealthSource`; token mã hoá AES-GCM trong KV
- Cron mỗi 30 phút: kéo activity mới, tải FIT lên R2, kéo health (ngủ, HRV, nhịp tim nghỉ)
- Idempotent theo activity ID; ghi thời điểm đồng bộ cuối cho từng nguồn
- **Trước khi code:** xác nhận các trường Personal API thực sự trả về (việc còn mở) và báo Penn

Đổi phạm vi (Penn duyệt ngày 2026-12-10): nguồn là intervals.icu thay cho Garmin Personal API. Adapter `intervals` (API key cá nhân, mã hoá AES-GCM) cài đặt `ActivitySource`, `HealthSource` cho activity, file FIT gốc và wellness (ngủ, HRV, nhịp tim nghỉ). Việc xác nhận trường thật áp dụng cho intervals.icu (xem Ghi chú).

## Ngoài phạm vi
- Phân tích (M5)

## Tiêu chí nghiệm thu
- [ ] Chạy cron 2 lần liên tiếp không tạo bản ghi trùng
- [ ] Lỗi mạng hoặc 401 được ghi log và hiện trạng thái trong màn Kết nối
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` cho phần đã triển khai

## Test bắt buộc
- Unit test adapter với response mẫu
- Integration test scheduled handler với fake adapter

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt lượt 1 ngày 2026-12-10

- Penn: "Tôi đồng ý hết các đề xuất". Nguồn đổi sang intervals.icu (xem dòng "Đổi phạm vi" ở mục Phạm vi). Lý do: Garmin chỉ cấp API cho doanh nghiệp được duyệt; thư viện không chính thức phải lưu mật khẩu Garmin và trái điều khoản.
- Plan `docs/tasks/T09/plan.md` (Codex lập 2026-12-09) viết cho Garmin. Giữ nguyên phần sync, cron, R2, idempotent, checkpoint và test; phần adapter lập lại cho intervals.icu.
- Lượt 2 (bắt buộc trước khi viết adapter): bảng khái niệm → trường thật → đơn vị → múi giờ → cách xử lý khi thiếu, cho activity, file FIT gốc và wellness (ngủ, HRV, nhịp tim nghỉ). Lấy từ tài liệu API chính thức của intervals.icu hoặc payload Penn đã che. Trình Penn duyệt.
- Q1: mức A, chỉ map trường bắt buộc đã xác minh.
- Q2: API trạng thái có auth và `no-store`. Mục trạng thái trong Settings chỉ làm khi Penn duyệt phần UI; màn đầy đủ để T29.
- Q3: lịch sử hoạt động 12 tuần theo spec §1.1. HRmax 12 tháng lấy từ intervals.icu nếu có, không có thì ghi là nguồn còn thiếu.
- Luật 3: Penn cho phép sửa cột nguồn ở spec §1.1 thành "Garmin qua intervals.icu". API key intervals.icu và khoá AES-GCM do Penn tự đặt bằng secret. Cron, KV, R2 và migration trình riêng trước khi thêm.
- T18 (đẩy bài lên intervals.icu) dùng lại adapter và API key này.

### Tiến độ lượt 1 ngày 2026-12-10

- Có handler đồng bộ theo từng người dùng với nguồn và kho FIT giả trong test. Giới hạn 32 trang mỗi luồng và 10 MiB mỗi FIT. Mốc chỉ tiến sau khi ghi đủ activity và wellness. Nhập lại bổ sung tham chiếu FIT còn thiếu, giữ vòng đã xử lý và giữ giá trị wellness khi nguồn trả thiếu. Dòng wellness nhập tay được giữ nguyên.
- `GET /api/sync/status` trả lần thành công gần nhất theo chủ phiên với `Cache-Control: no-store`. Handler log mã lỗi như `network` và `unauthorized`. Trạng thái lỗi của lần thử gần nhất chưa được lưu.
- Đã lập [bảng trường để duyệt lượt 2](T09/truong-intervals-icu.md). Tài liệu xác nhận các trường công bố nhưng quyền đọc activity Garmin qua intervals.icu có hạn chế. Garmin hiện công bố Personal API cho người dùng cá nhân. HRmax 12 tháng còn thiếu nguồn đã xác minh.
- CHỜ PENN: Duyệt bảng trường lượt 2 và chốt nguồn. Giữ intervals.icu sau khi xác nhận quyền đọc bằng mẫu activity, FIT và wellness đã che nhận dạng, hay chuyển sang Garmin Personal API chính thức? Nếu giữ intervals.icu, chốt thời lượng `moving_time`, nguồn HRV ban đêm và cửa sổ tải cùng quy tắc đọc chồng.
- CHỜ PENN: Duyệt riêng lịch 30 phút và cách gắn KV/R2 cho nguồn đã chọn. Duyệt đề xuất thêm bảng trạng thái lần thử gần nhất theo người dùng và nguồn, với thời điểm và mã lỗi cố định, để lưu được cả lần đầu thất bại. Chốt có hiển thị trạng thái trong Settings ở T09 hay đợi màn Kết nối T29.
- CHỜ PENN: Mở lại Codex với `RUN_PLANNER_ALLOW_PROTECTED=1` sau khi chốt nguồn. Hook phiên này chặn sửa cột nguồn spec §1.1 đã được duyệt ở lượt 1.

### Kiểm tra phần đã triển khai

- `pnpm check` đạt 668 test. `pnpm test:e2e` đạt 129 ca trên iPhone 14 Pro Max và desktop, gồm 4 ca API trạng thái. Một ca passkey nằm ngoài WebKit theo cấu hình sẵn có.
- Integration với D1 local xác nhận hai lượt chạy liên tiếp và chồng nhau giữ một activity và một FIT trên kho giả. Lượt cũ có thể bổ sung số đo còn thiếu mà vẫn giữ số đo và mốc mới. Có ca retry sau lỗi D1, nguồn trả lỗi mạng hoặc 401, giới hạn trang, FIT quá cỡ và dữ liệu nhập tay.
- Code review đã kiểm lại phần sửa hợp nhất wellness và tái dùng tham chiếu FIT. Cron thật và hiển thị lỗi trong Kết nối còn chờ duyệt, nên hai tiêu chí này vẫn mở.
- Security-reviewer đạt tại `0d64ec6`. `scripts/security-scan.sh` xanh với Gitleaks, Semgrep và OSV sau ngoại lệ esbuild T08. Playwright desktop đạt 50 ca bảo mật và 2 ca thiết lập phiên.

### Penn duyệt bổ sung ngày 2026-12-10 · chuẩn bị OAuth

- Adapter intervals.icu nhận thông tin đăng nhập dạng `{ kind: 'api_key' | 'oauth', ... }`: API key dùng Basic auth (`API_KEY:<key>`), OAuth dùng `Authorization: Bearer <token>`. T09 chỉ cài đặt `api_key`; nhánh `oauth` để T38.
- 401/403 từ intervals.icu thì đánh dấu nguồn "cần kết nối lại" (OAuth không có refresh token).
- Penn đã đăng ký app OAuth "RunPlanner" trên intervals.icu ngày 2026-12-10, đang chờ duyệt. Redirect URI: `https://vibe-run-planner.khoauth.workers.dev/api/connect/intervals/callback`.
