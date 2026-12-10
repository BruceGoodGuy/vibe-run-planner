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
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` cho toàn task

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
- Nguồn đã chốt là intervals.icu. CHỜ PENN: Duyệt bảng trường lượt 2 và xác nhận quyền đọc activity, FIT và wellness trên tài khoản bằng mẫu đã che nhận dạng. Mặc định đề xuất dùng `moving_time` và chỉ nhập HRV đêm khi xác minh được nguồn.
- CHỜ PENN: Duyệt bảng lần thử gần nhất theo người dùng và nguồn để lưu thời điểm cùng mã lỗi cố định, kể cả lần đầu thất bại. Mặc định lưu theo đề xuất này và hiển thị ở màn Kết nối T29.
- CHỜ PENN: Cho phép cập nhật cột nguồn spec §1.1 ở một lượt riêng. Mặc định ghi “Garmin qua intervals.icu” như đã duyệt lượt 1.

### Kiểm tra phần đã triển khai

- `pnpm check` đạt 668 test. `pnpm test:e2e` đạt 129 ca trên iPhone 14 Pro Max và desktop, gồm 4 ca API trạng thái. Một ca passkey nằm ngoài WebKit theo cấu hình sẵn có.
- Integration với D1 local xác nhận hai lượt chạy liên tiếp và chồng nhau giữ một activity và một FIT trên kho giả. Lượt cũ có thể bổ sung số đo còn thiếu mà vẫn giữ số đo và mốc mới. Có ca retry sau lỗi D1, nguồn trả lỗi mạng hoặc 401, giới hạn trang, FIT quá cỡ và dữ liệu nhập tay.
- Code review đã kiểm lại phần sửa hợp nhất wellness và tái dùng tham chiếu FIT. Cron thật và hiển thị lỗi trong Kết nối còn chờ duyệt, nên hai tiêu chí này vẫn mở.
- Security-reviewer đạt tại `0d64ec6`. `scripts/security-scan.sh` xanh với Gitleaks, Semgrep và OSV sau ngoại lệ esbuild T08. Playwright desktop đạt 50 ca bảo mật và 2 ca thiết lập phiên.

### Penn duyệt bổ sung ngày 2026-12-10 · chuẩn bị OAuth

- Adapter intervals.icu nhận thông tin đăng nhập dạng `{ kind: 'api_key' | 'oauth', ... }`: API key dùng Basic auth (`API_KEY:<key>`), OAuth dùng `Authorization: Bearer <token>`. T09 chỉ cài đặt `api_key`; nhánh `oauth` để T38.
- 401/403 từ intervals.icu thì đánh dấu nguồn "cần kết nối lại" (OAuth không có refresh token).
- Penn đã đăng ký app OAuth "RunPlanner" trên intervals.icu ngày 2026-12-10, đang chờ duyệt. Redirect URI: `https://vibe-run-planner.khoauth.workers.dev/api/connect/intervals/callback`.

### Review lượt 1 (Claude, 2026-12-10)

- [x] [Nên sửa] `scheduled.ts:69–78` · Một FIT quá cỡ hoặc hỏng chặn cả lượt và phần wellness · Lưu activity với FIT trống, ghi mã lỗi rồi tiếp tục. Lỗi mạng, 401/403 và giới hạn gọi API giữ mốc để thử lại.
- [x] [Nên sửa] `scheduled.ts:2,15`, `routes.ts:2,9` · Điều phối và route dùng kiểu repo D1 · Khai báo port `SyncStore`.
- [x] [Nên sửa] `scheduled.ts:46–47,72` · ID ghi key FIT có thể lệch với chủ repo · Lấy repo qua `forUser` với chính ID dùng cho key.
- [x] [Nên sửa] `docs/tasks/T09-keo-du-lieu-garmin-theo-lich.md:29–30` · Tick tiêu chí sớm · Bỏ tick và giữ kết quả kiểm tra theo phạm vi đã triển khai.
- [x] [Nên sửa] `scheduled.test.ts:204` · Tên ca retry che việc tải FIT lần hai · Đổi tên và kiểm rõ hai lần tải cùng dữ liệu file được giữ.
- [x] [Gợi ý] `scheduled.ts:75` · Adapter có thể đưa nhãn nguồn nhập tay hoặc tải FIT · Gắn nhãn `garmin` ở điều phối cho dữ liệu cổng Garmin.
- [x] [Gợi ý] `training-repo.ts:225` · Chỉnh sửa hoặc số đo đến muộn từ nguồn chưa được cập nhật vào activity đã nhập · Ghi rõ chính sách giữ chỉnh sửa và chỉ bổ sung FIT.
- [x] [Gợi ý] `training-repo.ts:379` · `syncState.set` có thể ghi mốc giữa lượt · Ghi rõ dùng `advance` cho đồng bộ theo lịch.
- [x] [Gợi ý] `training-repo.test.ts:1` · Thiếu ca trực tiếp cho ba hàm repo mới · Kiểm riêng bổ sung FIT, hợp nhất wellness và mốc không lùi.
- [x] [Gợi ý] `docs/tasks/T09/plan.md:9` · Plan cũ còn trỏ adapter Garmin · Ghi chú đã thay bằng intervals.icu.
- [ ] [Gợi ý] `ports.ts:31` · Chưa chốt mốc đầu và khoảng đọc chồng wellness · CHỜ PENN: Duyệt cửa sổ khi duyệt bảng trường. Mặc định đề xuất lấy 14 ngày lịch khi chạy lần đầu và đọc lại 7 ngày lịch ở mỗi lượt sau.
- [x] [Nên sửa] `ports.ts:26`, `scheduled.ts:69–71` · Giới hạn FIT áp sau khi tải hết · Chuyển port sang stream, kiểm chiều dài khai báo, đếm byte và hủy khi vượt 10 MiB.
- [x] [Nên sửa] `ports.ts:16–18`, `packages/contracts/src/sync.ts:12–14` · Dữ liệu nguồn đi vào D1 và key FIT qua kiểu TS · Validate activity và wellness bằng Zod ở tầng điều phối.
- [x] [Nên sửa] `routes.ts:16` · Status parse có thể ném khi D1 có mốc sai định dạng · Dùng `safeParse` và trả lỗi kiểm soát được.
- [ ] [Gợi ý] `docs/tasks/T09-keo-du-lieu-garmin-theo-lich.md:21,47` · Thiết kế mã hóa API key còn thiếu chi tiết · CHỜ PENN: Duyệt KV và cách cấp API key, khóa AES-GCM. Mặc định đề xuất Penn tự đặt thông tin xác thực, dùng IV ngẫu nhiên 96 bit mỗi lần, AAD theo người dùng và nguồn, khóa không xuất được, lưu phiên bản khóa và kiểm log không chứa token.
- [ ] [Gợi ý] `apps/app/src/worker/index.ts:100` · Cron thật chưa nối handler · CHỜ PENN: Duyệt cron mỗi 30 phút và binding R2/KV. Mặc định đề xuất repo và adapter riêng cho từng người, kho FIT riêng theo tiền tố người dùng, cache thông tin đăng nhập theo từng người và nguồn.

Commit `02a107e` sửa 13 mục đã đánh dấu. Khi đồng bộ lại activity đã nhập, chỉ bổ sung tham chiếu FIT còn thiếu. Giữ tên, cự ly, nhịp tim và các chỉnh sửa đang lưu, kể cả khi nguồn gửi bản mới. Giữ nguyên vòng và chỉ số đã xử lý.

### Soát lại phần sửa

- `e3c123e` xử lý hai phát hiện soát lại. Bộ đọc khởi động hủy stream quá cỡ và trả lỗi ngay. Handler kiểm mốc D1 bằng cùng schema với API trạng thái trước khi so sánh và báo lỗi khi mốc hỏng.
- Activity sai Zod bị bỏ qua với mã `invalid_response`. Trang hoặc mục wellness sai Zod giữ mốc để thử lại. CHỜ PENN: Duyệt cách xử lý wellness sai cố định cùng bảng trường. Mặc định giữ mốc và báo lỗi để có thể thử lại.
- CHỜ PENN: Duyệt điều kiện nối adapter thật cùng bảng trường. Mặc định áp thời hạn cho cả kết nối và đọc body, đếm byte trước và sau giải nén, phân loại gzip hỏng thành `invalid_response` riêng activity và kiểm các hành vi này bằng fixture.

### Kiểm tra sau review lượt 1

- Trên `e3c123e`, `pnpm check` xanh với 707 ca đạt và một ca skip có sẵn. `pnpm test:e2e` xanh với 163 ca đạt trên iPhone 14 Pro Max và desktop, ba ca skip có sẵn.
- Security-reviewer đạt trên `e3c123e`, đã kiểm đủ checklist SECURITY §3. Deadline khi nối adapter thật nằm trong mục CHỜ PENN ở trên.
- Gitleaks sạch. Semgrep chạy 118 rule trên 353 file Git, không có phát hiện. Playwright bảo mật đạt 50 ca và hai ca thiết lập phiên. Script tổng trả lỗi vì OSV không nhận đường dẫn lockfile trong bản xuất trên Windows. Quét trực tiếp lockfile có cùng SHA-256 đạt với ngoại lệ esbuild T08 đã có.
- Vite tự nạp cấu hình cục bộ ở lần kiểm ban đầu. Các lượt xác minh cuối chạy trên bản xuất Git tách biệt. Lần thử đầu trong bản xuất khiến pnpm tự chạy bước liên kết từ cache. Đã khôi phục liên kết package của repo về đúng workspace trước khi chạy lại, với chế độ tự cài của pnpm đã tắt.
