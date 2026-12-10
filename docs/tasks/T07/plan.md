# T07 · Mã khôi phục, Turnstile, nhật ký đăng nhập

## Hiểu task

Cho Penn lấy lại quyền truy cập khi mất thiết bị bằng một trong 10 mã dùng một lần, có Turnstile và khóa 15 phút sau lần sai thứ năm. Mã thô chỉ hiện lúc tạo. Tận dụng session, cookie và repository auth từ T06/T08, thêm email khi dùng mã và nhật ký trên MSecurity.

## File sẽ tạo hoặc sửa

- `packages/contracts/src/auth.ts` và cấu hình env của Worker — DTO cho tạo bộ mã, xác thực mã và trả nhật ký. Validate mọi đầu vào ở biên.
- `apps/app/src/worker/modules/auth/` — thêm luồng mã khôi phục, cửa sổ khóa, kiểm Turnstile, xác minh lại passkey cho thao tác nhạy cảm và cấp session theo đường chuẩn.
- `packages/db/src/repositories/auth-repo.ts` cùng schema/migration nếu được duyệt — tận dụng `recovery_codes`, `login_log`; tiêu thụ mã và cấp phiên nguyên tử, giữ bộ đếm thất bại dùng chung giữa các Worker.
- `packages/adapters/src/` và điểm lắp ghép Worker — port Mailer, adapter Turnstile và adapter email đã chọn. Email chỉ báo sự kiện, không gửi mã hoặc liên kết chứa bí mật.
- `apps/app/src/web/features/auth/`, router và `e2e/recovery.spec.ts` — MRecovery, liên kết tại MLogin và nhật ký MSecurity theo canvas, kèm test.

## Test

- Unit test PBKDF2, salt riêng, chuẩn hóa đầu vào, tạo lại bộ mã và thu hồi bộ cũ; số vòng PBKDF2 được chọn sau khi đọc khuyến nghị và đo CPU Worker.
- Integration với clock giả: lần sai thứ 4/5/6, ngay trước và sau 15 phút, dùng mã đồng thời, cấp phiên thất bại, Turnstile từ chối, adapter mail báo lỗi và nhật ký che dữ liệu.
- Playwright iPhone/desktop và axe. Xác nhận luồng Turnstile test key trên preview, cookie, bảo vệ Origin, CSP và response mã khôi phục không lưu cache. Chạy kiểm repo, E2E và security review.

## Rủi ro và điểm chưa rõ

- Khóa tài khoản có thể làm người dùng tạm mất đường phục hồi. Giữ passkey hoạt động; Turnstile và rate-limit theo IP là lớp bảo vệ bổ sung.
- KV nhất quán trễ khó đảm bảo dùng mã một lần và khóa đúng 15 phút. Ưu tiên kiểm và ghi trạng thái ở D1 theo thao tác nguyên tử, kể cả khi request đồng thời.
- Phiên bị đánh cắp có thể dùng để tạo mã nếu thiếu xác minh lại. Luồng vừa dùng mã cần quyền thêm passkey giới hạn, quyết định riêng với quyền tạo bộ mã mới.

## Cần Penn cho phép

- Schema/migration cho cửa sổ khóa D1 và thông tin xác minh lại nếu cần. Secret, binding Turnstile và email. Xác nhận tên miền/người gửi với nhà cung cấp trước khi cấu hình. Adapter ưu tiên WebCrypto và HTTP hiện có.

## Câu hỏi cho Penn

1. Chọn Cloudflare Email Routing, Resend hay Postmark? **Mặc định:** Cloudflare nếu account và địa chỉ nhận đã xác minh đáp ứng nhu cầu. Resend là phương án HTTP khi có miền gửi phù hợp. Postmark là phương án nếu Penn đã dùng dịch vụ email giao dịch. Xác minh điều kiện gửi thực tế trước khi tích hợp.
2. Lưu khóa 15 phút ở đâu? **Mặc định:** D1 với cập nhật nguyên tử; khóa riêng luồng mã khôi phục và vẫn cho xác minh passkey.
3. Khi nào cần xác minh passkey lại? **Mặc định:** trước khi tạo/thay mã hoặc đổi passkey. Phiên phục hồi mới chỉ cấp quyền hẹp để thêm thiết bị theo chính sách sẽ chốt.
4. Xử lý email lỗi thế nào? **Mặc định:** giữ hiệu lực phiên đã cấp, ghi lỗi nhà cung cấp đã che. Nếu cần bảo đảm gửi lại, xin duyệt thiết kế outbox riêng.
