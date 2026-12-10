# T07 · Mã khôi phục, Turnstile, nhật ký đăng nhập

| | |
|---|---|
| Giai đoạn | M1 · Đăng nhập |
| Module | auth |
| Phụ thuộc | T06 |
| Nhãn | `security` |
| Màn hình mẫu | [`MRecovery`](../../design/screens/MRecovery.html), [`MSecurity`](../../design/screens/MSecurity.html) |
| Spec | SECURITY.md |

## Mục tiêu
Mất điện thoại vẫn vào lại được, và không ai dò được mã.

## Phạm vi
- 10 mã khôi phục, lưu hash PBKDF2 (WebCrypto), mỗi mã dùng 1 lần, hiện 1 lần lúc tạo
- Turnstile ở form mã khôi phục; rate limit 5 lần sai / 15 phút
- Gửi email báo khi dùng mã (adapter `Mailer`; dùng Cloudflare Email Routing hoặc nhà cung cấp Penn chọn, hỏi trước)
- Nhật ký đăng nhập: thời gian, thiết bị, kết quả; hiện trong `MSecurity`

Đổi phạm vi (Penn duyệt ngày 2026-12-10): nhà cung cấp email là Resend, gọi bằng `fetch`, không cài SDK (xem Ghi chú).

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Mã đã dùng không dùng lại được
- [x] Sai 5 lần thì bị khoá đúng 15 phút
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Unit test hash và so sánh
- E2E luồng khôi phục với Turnstile ở chế độ test key

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T06 (2026-12-08)
- MLogin (`apps/app/src/web/features/auth/LoginScreen.tsx`) chưa có link "Dùng mã khôi phục" của màn mẫu; T07 thêm link và luồng.
- Đăng nhập bằng mã khôi phục nên tạo phiên bằng cùng đường với passkey (`sessions.create`, cookie `setSessionCookie` trong `modules/auth/cookie.ts`) và ghi nhật ký qua `authLookup`.
- `RATE_LIMIT_AUTH` đang dùng khoá chung `unknown` khi không có IP; `env.test` nới lên 1000/phút cho e2e, production giữ 10/phút.
- **security-reviewer T06 (Medium):** thêm passkey, xoá passkey, thu hồi phiên chỉ cần một phiên còn hạn (tới 30 ngày). Kẻ cướp phiên có thể cài passkey của mình. Nên đòi xác minh lại gần đây (ceremony `get` với purpose `reauth`, hoặc `authenticated_at` trên phiên, hạn khoảng 5 phút) trước khi thêm hay xoá passkey và tạo mã khôi phục; ghi `login_log` khi có passkey mới.
- security-reviewer T06 (Low): RP ID và origin đang lấy từ Host của request. Cân nhắc cố định bằng biến môi trường (Zod) và tắt `workers_dev` khi có tên miền riêng.
- Turnstile cần nới CSP (`script-src`/`frame-src` đã có `challenges.cloudflare.com`); có thể phải trả `style-src 'unsafe-inline'` (SECURITY §2).

### Penn duyệt lượt 1 ngày 2026-12-10

- Plan: `docs/tasks/T07/plan.md` (Codex lập 2026-12-09). Penn: "Tôi đồng ý hết các đề xuất".
- Email: **Resend**. App chạy trên `vibe-run-planner.khoauth.workers.dev`, không có tên miền trên Cloudflare nên không dùng được Cloudflare Email Routing. Giai đoạn cá nhân: gửi từ địa chỉ thử của Resend tới email tài khoản Resend của Penn, chưa cần xác minh tên miền. Khi public và có tên miền riêng thì xác minh tên miền gửi (việc sau, ngoài T07).
- `Mailer` là port. Adapter Resend gọi HTTP bằng `fetch`, không cài SDK. Địa chỉ nhận lấy từ cấu hình, không ghi cứng trong code.
- Khoá chống dò mã: thao tác nguyên tử trên D1.
- Sau khi dùng mã khôi phục: bắt buộc tạo passkey mới ngay trong phiên khôi phục.
- Email lỗi: vẫn cho khôi phục, ghi `email_failed` vào nhật ký MSecurity và hiện cảnh báo ở MSecurity.
- Luật 3: Penn cho phép migration cho mã khôi phục, khoá và nhật ký theo plan; trình schema cho Penn xem trước khi tạo migration. Secret `RESEND_API_KEY` và secret Turnstile do Penn tự đặt, agent không đọc hay đặt secret. Không thêm binding ngoài plan.

### Đề xuất lượt 2

- CHỜ PENN: duyệt đề xuất schema bản 2. Mặc định dùng [đề xuất bản 2](T07/de-xuat-schema.md), gồm tiền tố nhận diện bộ mã, hạn mức theo IP, đặt chỗ trước PBKDF2 và tách sự kiện khỏi kết quả đăng nhập.
- CHỜ PENN: Sau khi duyệt schema, có thể mở phiên cho phép sửa schema/migration và cấu hình Turnstile, Resend không? Mặc định Penn tự đặt các khoá đã duyệt và một khoá riêng để băm IP nếu duyệt hạn mức bản 2. Site key và địa chỉ gửi/nhận lấy từ cấu hình.

### Penn duyệt lượt 2 ngày 2026-12-10

- Penn: "Duyệt T07". Hiểu là duyệt schema bản 2 và đồng ý mọi mặc định đang chờ:
  - Dùng [đề xuất schema bản 2](T07/de-xuat-schema.md): tiền tố nhận diện bộ mã, hạn mức theo IP (băm HMAC), đặt chỗ nguyên tử trước PBKDF2, tách bảng sự kiện khỏi kết quả đăng nhập. Luật 3: được tạo migration theo bản 2.
  - Slot `NOT NULL`: nếu bảng cũ đã có dòng thì dừng, hỏi Penn chọn chuyển đổi hay phát hành lại.
  - Secret: Penn tự đặt `RESEND_API_KEY`, secret Turnstile và một khoá riêng để băm IP. Agent không đọc hay đặt secret. Site key, địa chỉ gửi/nhận lấy từ cấu hình.
  - Route khôi phục: 403 khi Turnstile từ chối token, 503 khi Siteverify lỗi.
  - Giữ phạm vi đã duyệt: chưa thêm xác minh lại khi thu hồi phiên (trình riêng), giữ nội dung email báo sự kiện, đổi cách chọn mục nhật ký (thêm lượt thành công gần nhất) để thay đổi sau.
- Bước kế: triển khai lượt 2 (migration, nối luồng khôi phục), rồi đánh dấu các mục review ở trên.

### Kết quả phần đã triển khai

- API và MSecurity hiển thị 20 lượt gần nhất của tài khoản. Đã kiểm cách ly tài khoản, `no-store`, kết quả passkey và trường hợp nhật ký chậm. Adapter Turnstile, Resend và hàm PBKDF2 đã có test riêng.
- `pnpm check` đạt 670 test. `pnpm test:e2e` đạt 129 ca trên `iphone-14-pro-max` và `desktop`, gồm 4 ca nhật ký với axe. Một ca passkey hiện hữu chỉ chạy trên Chromium.
- `security-reviewer` và `ui-reviewer` đạt cho phần đã triển khai. Gitleaks và Semgrep sạch, OSV sạch sau ngoại lệ T08 đã ghi, E2E bảo mật đạt 50 ca.
- Hai tiêu chí dùng mã một lần, khóa đúng 15 phút và E2E Turnstile test key chờ triển khai lượt 2. Giữ T07 ở `doing` và soát lại sau khi nối luồng khôi phục.

### Review lượt 1 (Claude, 2026-12-10)

- [x] [Phải sửa] `docs/tasks/T07/de-xuat-schema.md:12` · `email_failed` và `passkey_added` trong `login_log.result` làm hỏng contract và bảng thiếu CHECK · Tách bảng sự kiện, CHECK cho `method` và `result` trong bản 2 (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Phải sửa] `docs/tasks/T07/de-xuat-schema.md:17` · Slot và mã bí mật không xác định được người dùng khi có nhiều tài khoản · Tra bằng ID công khai của bộ mã và slot trong bản 2 (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Nên sửa] `packages/adapters/src/turnstile.ts:26` · Siteverify dùng khoá test trả `example.com` và thiếu `action` · Kiểm phản hồi mẫu ở `ENV=test` và tiếp tục so hostname/action bên ngoài chế độ test (`8a072fb`). [Tài liệu Cloudflare](https://developers.cloudflare.com/turnstile/troubleshooting/testing/#validation-response)
- [x] [Nên sửa] `docs/tasks/T07/de-xuat-schema.md:8` · Cửa sổ trượt lưu JSON khó duy trì và chưa rõ cách đếm mã hỏng · Dùng bộ đếm cửa sổ cố định, đếm mã sai định dạng hoặc slot không tồn tại sau Turnstile trong bản 2 (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Nên sửa] `docs/tasks/T07/de-xuat-schema.md:18` · Batch không tự rollback khi INSERT chèn 0 dòng · Chặn các lệnh sau bằng `EXISTS`, kiểm số dòng, xử lý `fail` hoặc `locked` trong bản 2 (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Nên sửa] `docs/tasks/T07/de-xuat-schema.md:7` · Slot nullable tạo hai kiểu bản ghi · Đề xuất `NOT NULL` sau khi xác nhận bảng cũ trống (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2 và cách xử lý nếu bảng có dòng. Mặc định dừng để chọn chuyển đổi hoặc phát hành lại. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Nên sửa] `apps/app/src/web/features/auth/SecurityScreen.tsx:115` · Thao tác bảo mật chưa làm mới nhật ký · Tải lại nhật ký độc lập với passkey và phiên, kiểm hồi quy trên hai profile (`0670a6c`).
- [x] [Gợi ý] `docs/tasks/T07/de-xuat-schema.md:11` · Chưa rõ quan hệ challenge xác minh lại và challenge đăng ký, thiếu mục đích thu hồi phiên · Bản 2 đề xuất hai challenge cùng ràng buộc đúng phiên. CHỜ PENN: thêm xác minh lại khi thu hồi phiên không? Mặc định giữ phạm vi đã duyệt và trình thay đổi này riêng. Penn duyệt mọi mặc định (2026-12-10): giữ mặc định.
- [x] [Gợi ý] `apps/app/src/worker/modules/auth/ports.ts:19` · Hàm băm và adapter chưa được gọi từ Worker · Ghi rõ các thành phần đã có test riêng và sẽ nối sau khi Penn duyệt schema bản 2.
- [x] [Gợi ý] `apps/app/src/worker/modules/auth/recovery-hash.ts:8` · Cần chọn số vòng với chi phí phù hợp cho mã ngẫu nhiên 130 bit · Chọn mặc định 10.000 vòng cho mã mới, giữ số vòng theo bản ghi khi xác minh (`38d5a97`).
- [x] [Gợi ý] `apps/app/src/worker/modules/auth/ports.ts:19` · Email báo sự kiện chưa có thời điểm và nhãn thiết bị · CHỜ PENN: có bổ sung dữ liệu vào email Resend không? Mặc định giữ nội dung báo sự kiện đã duyệt. Penn duyệt mọi mặc định (2026-12-10): giữ mặc định.
- [x] [Gợi ý] `apps/app/src/web/features/auth/SecurityScreen.tsx:45` · Hậu tố thiết bị trống thừa so với màn mẫu · Hiện đúng “Mã khôi phục” khi không có nhãn thiết bị (`0670a6c`).
- [x] [Nên sửa] `docs/tasks/T07/de-xuat-schema.md:16` · Khoá theo tài khoản có thể làm Penn mất đường khôi phục từ mọi IP · Khoá theo IP đã chuẩn hoá trong bản 2, có đánh đổi cho mạng dùng chung (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2 và khoá HMAC riêng. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Nên sửa] `docs/tasks/T07/de-xuat-schema.md:18` · Các lượt song song lọt qua trước khi bộ đếm ghi nhận sai · Đặt chỗ nguyên tử trước PBKDF2 và kiểm 10 lượt cùng lúc trong bản 2 (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Gợi ý] `packages/adapters/src/turnstile.ts:20` · Siteverify thiếu `remoteip` và chưa nêu cách gửi `idempotency_key` khi retry · Adapter nhận IP hợp lệ, bản 2 ghi nguồn header Cloudflare và quy tắc UUID khi có retry (`8a072fb`, `fd29df1`).
- [x] [Gợi ý] `apps/app/src/worker/modules/auth/ports.ts:23` · Route khôi phục cần validate token và từ chối khi Siteverify lỗi · Adapter đã kiểm chuỗi dài 1–2.048 ký tự (`8a072fb`). CHỜ PENN: duyệt đề xuất schema bản 2 để nối kiểm ở route. Mặc định trả 403 khi token bị từ chối và 503 khi Siteverify lỗi. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Gợi ý] `apps/app/src/worker/modules/auth/recovery-hash.ts:8` · Cần chốt số vòng và chỉ băm sau khi Turnstile xác nhận · Dùng mặc định đã đo (`38d5a97`) và ghi thứ tự bắt buộc ở bản 2 (`fd29df1`).
- [x] [Gợi ý] `docs/tasks/T07/de-xuat-schema.md:19` · Chưa nêu thuộc tính cookie khôi phục và test chặn API tài khoản · Bản 2 ghi thuộc tính, hạn và phép kiểm cùng phiên thường (`fd29df1`). CHỜ PENN: duyệt đề xuất schema bản 2. Penn duyệt bản 2; đã làm ở lượt 2.
- [x] [Gợi ý] `apps/app/src/worker/modules/auth/service.ts:195` · Nhiều lượt sai có thể đẩy bản ghi thành công khỏi màn hình 20 lượt · CHỜ PENN: có đổi cách chọn mục nhật ký không? Mặc định giữ thêm lượt thành công gần nhất nếu nằm ngoài 20 lượt, trong một thay đổi sau. Penn duyệt mọi mặc định (2026-12-10): giữ mặc định.

Đo PBKDF2 trong workerd cục bộ, dùng 15 mẫu mỗi cấu hình sau lượt làm nóng. 10.000 vòng mất trung vị 6,40 ms cho một mã và 39,75 ms cho bộ 10 mã. 20.000 vòng lần lượt mất 9,16 ms và 70,45 ms. Đây là thời gian khứ hồi cục bộ, gồm cả request và response. Đo CPU của Worker khi nối luồng để xác nhận mức mặc định phù hợp lúc tạo cả bộ.

### Kiểm tra sau review

- `pnpm check` đạt 699 ca, một ca skip có sẵn. `pnpm test:e2e` đạt 165 ca, ba ca skip có sẵn, gồm sáu ca nhật ký trên `iphone-14-pro-max` và `desktop` có axe. Các lần này dùng worktree sạch cùng thư viện đã có.
- `security-reviewer` đạt phần đã triển khai, không còn phát hiện runtime. Đề xuất đã giữ bộ đếm của IP khi giải phóng lượt thành công và ràng buộc challenge đăng ký passkey với đúng phiên đã xác minh lại (`653167d`).
- Gitleaks, Semgrep và 50 ca E2E bảo mật đạt. Script tổng hợp trả mã 1 vì OSV không nhận diện tên lockfile trong worktree Windows. Quét trực tiếp cùng lockfile (đối chiếu SHA-256) đạt, dùng ngoại lệ T08 cho GHSA-67mh-4wv8-2f99 như hiện hành.
- `ui-reviewer` đạt ở 430 × 932 và 1280 × 900. Kiểm nhãn mã khôi phục, axe, vùng bấm và focus. `code-reviewer` không có phát hiện ở các commit sửa code.
- T07 tiếp tục ở `doing`. Tiêu chí nghiệm thu và E2E toàn luồng khôi phục còn chờ schema bản 2 cùng bước cấu hình đã ghi.

### Secret production (Penn, 2026-12-10)

- Penn đã tự đặt bằng `wrangler secret put` (đã kiểm `wrangler secret list`): `TURNSTILE_SECRET`, `RESEND_API_KEY`, `IP_HASH_KEY`. Tên khoá băm IP chốt là `IP_HASH_KEY`: code lượt 2 dùng đúng tên này, thêm vào schema env (Zod) và `.dev.vars.example`.
- Turnstile: widget cho hostname `vibe-run-planner.khoauth.workers.dev`. Site key (công khai) Penn đưa khi bắt đầu lượt 2, ghi vào cấu hình.
- Email: Penn đưa địa chỉ gửi và nhận khi bắt đầu lượt 2 (không phải secret).

### Cấu hình lượt 2 (Penn, 2026-12-10)

- Site key Turnstile (công khai): `0x4AAAAAAGo8Fd-VxQTdirnN`, ghi vào `vars` của wrangler.
- Địa chỉ gửi: `onboarding@resend.dev` (địa chỉ thử của Resend), ghi vào `vars`.
- Địa chỉ nhận: repo public nên **không ghi vào repo**. Penn chọn phương án A: địa chỉ nhận là secret `MAIL_TO`, Penn tự đặt bằng `wrangler secret put MAIL_TO`. Code đọc qua schema env (Zod) và thêm tên vào `.dev.vars.example`. Agent không đọc hay đặt secret.
- Penn báo đã tự đặt `MAIL_TO` cho production (2026-12-10). Giá trị là email chủ tài khoản Resend, vì địa chỉ gửi `onboarding@resend.dev` chỉ gửi tới chủ tài khoản.

### Lượt 2: triển khai và kiểm tra (Claude, 2026-12-10)

- Migration `0002_t07_recovery.sql` (schema bản 2). Chép NULL cho `set_id`/`slot` để bảng `recovery_codes` cũ có dòng thì migration dừng (đã thử bằng node:sqlite).
- Lệch màn mẫu MRecovery: nhãn "Mã gồm 44 ký tự" (mẫu ghi 12) và ô nhập là textarea 2 dòng, vì mã gồm ID bộ + slot + 26 ký tự bí mật.
- Adapter Turnstile và Resend dùng `redirect: manual`: workerd từ chối `redirect: error` nên mọi lượt thành `turnstile_unavailable`.
- Endpoint test-only `POST /api/__test__/passkey` (404 ngoài ENV=test) để e2e nạp passkey có sẵn; đăng xuất xoá thêm cookie `__Host-recovery`.
- E2E MRecovery không đóng băng giờ (lệch `docs/TESTING.md`): với `page.clock.setFixedTime` widget Turnstile thật không trả token. Màn này không hiện ngày giờ; khối MSecurity vẫn đóng băng giờ.
- Kiểm tra: `pnpm check` 796 ca (1 skip sẵn), `pnpm test:e2e` 184 ca (4 skip: 2 sẵn có, 2 là tạo mã ở MSecurity trên WebKit vì không có passkey ảo). `security-reviewer` ĐẠT, script quét sạch, 51 ca E2E bảo mật. `code-reviewer` không có Phải sửa. `ui-reviewer` không có Phải sửa; đã sửa bề ngang Turnstile, mũi tên "Quay lại" ẩn với trình đọc màn hình, `tabular-nums`, ngắt dòng mã theo nhóm.
- Việc phát sinh, chưa làm (cần task riêng hoặc Penn quyết):
  - Bỏ mục đích challenge `add` đã thành code chết (cần migration sửa CHECK `auth_challenges`).
  - Tab bar che nút "Đăng xuất" khi focus bằng bàn phím ở 430 px (có từ T06): cần `scroll-padding-bottom` trong `packages/ui`.
  - Dọn `auth_recovery_grants` hết hạn và giới hạn `login_log`; gộp các dòng "Bị chặn" liên tiếp.
  - Nhắc xoá clipboard sau khi chép mã; gợi ý "đăng xuất mọi thiết bị khác" sau khi khôi phục (khôi phục hiện giữ phiên và passkey cũ, có email và sự kiện báo).
  - Hằng `TURNSTILE_ACTION` lặp ở web và worker, nên chuyển vào `packages/contracts`.
