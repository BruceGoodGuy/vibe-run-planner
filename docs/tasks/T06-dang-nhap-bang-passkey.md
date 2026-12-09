# T06 · Đăng nhập bằng passkey

| | |
|---|---|
| Giai đoạn | M1 · Đăng nhập |
| Module | auth |
| Phụ thuộc | T05, T08 |
| Nhãn | `security` |
| Màn hình mẫu | [`MLogin`](../../design/screens/MLogin.html), [`MSecurity`](../../design/screens/MSecurity.html) |
| Spec | SECURITY.md |

## Mục tiêu
Penn đăng nhập bằng Face ID; không ai khác tạo được tài khoản.

## Phạm vi
- `@simplewebauthn/server` + `@simplewebauthn/browser`; RP ID là host hiện tại của Worker
- Đăng ký passkey đầu tiên chỉ bằng `SETUP_TOKEN` (dùng một lần, so sánh thời gian hằng)
- Phiên `__Host-session` theo SECURITY §1; lưu hash ID phiên trong D1; đăng xuất, thu hồi phiên
- Thêm passkey cho thiết bị mới từ thiết bị đã đăng nhập
- Màn `MLogin` và phần passkey/phiên trong `MSecurity`

## Ngoài phạm vi
- Mã khôi phục (T07)

## Tiêu chí nghiệm thu
- [x] Không có cách nào tạo passkey khi đã có passkey mà không đăng nhập
- [x] Phiên hết hạn hoặc bị thu hồi thì API trả 401 ngay
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- E2E đăng ký + đăng nhập bằng virtual authenticator (Chromium)
- Test cookie flags
- Test `SETUP_TOKEN` chỉ dùng được 1 lần

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Hỏi đáp và quyết định (2026-12-08, Penn duyệt plan)
- Thư viện: `@simplewebauthn/server` 14.1 (MIT, ~14,6 triệu lượt/tuần) trong `packages/adapters`; `@simplewebauthn/browser` 14.0 (MIT) cho web.
- Challenge lưu ở bảng D1 `auth_challenges` (migration `0001`, chỉ thêm bảng): dùng một lần bằng `DELETE … RETURNING`, hạn 5 phút. Không dùng KV (không bảo đảm dùng một lần). `user_id` không FK vì challenge `setup` mang id của người dùng sắp tạo.
- Thêm passkey: ceremony chạy ngay trên thiết bị đã đăng nhập (trình duyệt cho chọn khoá bảo mật hoặc QR bằng điện thoại khác). Mã liên kết dùng một lần: để task sau nếu cần.
- `SETUP_TOKEN` "dùng một lần" = thiết lập đóng vĩnh viễn khi đã có người dùng đầu tiên (`bootstrapFirstUser` nguyên tử). Người dùng thứ hai trở đi: luồng mời, task sau.
- `SETUP_TOKEN` tuỳ chọn (trống = tắt thiết lập, route trả 404). Penn tự đặt secret production và thêm vào `.dev.vars`/`.dev.vars.test`; `env.test` trong `wrangler.jsonc` có giá trị test.
- Con số: ID phiên 32 byte, hạn tuyệt đối 30 ngày, cookie `HttpOnly; Secure; SameSite=Strict; Path=/` (SECURITY §1); challenge 32 byte, hạn 5 phút (WebAuthn L3); cập nhật `last_seen_at` tối đa 5 phút/lần, body 16 KB, không xoá passkey cuối (quy tắc app).
- Kiểm rủi ro đầu task: Playwright WebKit trên `http://localhost` lưu nhưng KHÔNG gửi cookie `Secure` (Chromium thì gửi). Cách xử lý chỉ ở phía test: e2e iPhone lấy phiên qua `/api/__test__/session` rồi `context.addCookies(secure: false)`. Code chạy thật không đổi. **Sửa 2026-12-09:** cách này hỏng trên WebKit Linux của CI (PR #15 đỏ ở 2 test MSecurity); đổi sang chặn `/api/*` bằng `context.route` và gửi lại qua `route.fetch` kèm cookie phiên.
- `@simplewebauthn/server` chạy được trên workerd: test tích hợp dùng authenticator phần mềm (ES256, attestation none) đi hết đường thật của thư viện.
- D1 trong vitest pool Workers chỉ cô lập theo file, không theo test: file test cần bảng `users` trống gọi `resetAllUsers` trước mỗi test.

### Phát sinh khi làm (2026-12-08)
- Lệch màn mẫu: chưa có tab bar trên MSecurity (khung app có tab bar sẽ làm ở task sau). Nhãn passkey ghi theo thiết bị (`device-label.ts`), không ghi "Face ID"/"Touch ID" vì server không biết loại xác thực. Màn thiết lập (`/setup`) không có màn mẫu: dựng theo MLogin (nền cobalt, Card trắng).
- Zod v4 dò `new Function('')` gây vi phạm CSP trên trình duyệt sau khi web dùng schema của contracts: đặt `z.config({ jitless: true })` trong `packages/contracts/src/zod-config.ts`.
- `env.test` nới `RATE_LIMIT_AUTH` lên 1000/phút (Penn đã cho phép): e2e chạy nối tiếp nhiều lượt bị 429.
- Bundle web tăng lên khoảng 105 KB gzip vì có Zod; nếu cần gọn thì xem lại ở T03.

### Kết quả review (2026-12-09)
- security-reviewer: ĐẠT, không có Critical/High. Đã sửa: so `userHandle` khi đăng nhập, sửa tên purpose `add` trong SECURITY. Chuyển sang T07: xác minh lại trước khi thêm/xoá passkey (Medium), cố định RP ID (Low). Để lại: code test-only vẫn nằm trong bundle production, đã có ba lớp chặn lúc chạy.
- code-reviewer: không có "Phải sửa". Đã sửa: kiểm kết quả `recordUse`, luật dependency-cruiser `db-testing-only-in-tests`, test 404 cho `POST /api/__test__/*` ngoài ENV=test, adapters chỉ export `simpleWebAuthn` (`satisfies PasskeyCeremony`). Để lại: port `AuthStore` còn dùng kiểu của `@run-planner/db`; muốn tách thì phải chuyển kiểu record sang contracts, nên làm riêng.
- ui-reviewer: đã sửa ngày `07/01` (trước là `07-01`, có unit test), viền focus trong card trắng của /setup, lỗi mã thiết lập gắn vào ô (aria-invalid, focus về ô), bố cục MSecurity theo mẫu (tiêu đề khối ngoài card, hàng 56 px, nút viền), vùng thông báo không chiếm chỗ, nút MLogin 56 px, nền cobalt tràn ngang trên desktop.

### Chuyển từ T08 (2026-12-08)
- Dùng `createRepos(env.DB, deps).authLookup` (tra credential/session, ghi log) và `forUser(userId)` sau khi biết user. Session lưu hash của id, không lưu id thô.
- Thêm bước `wrangler d1 migrations apply DB --local` trước `pnpm dev` trong `webServer` của Playwright để e2e có bảng.

### Chuyển từ T05 (2026-12-07)
- Cài `SessionVerifier` (`apps/app/src/worker/lib/session.ts`) bằng repository D1, thay `denyAllSessions` ở `src/worker/index.ts`.
- security-reviewer T05 (Low): kiểm cookie `__Host-session` bằng Zod (độ dài, bảng chữ base64url của ID 256 bit) trước khi hash và truy vấn.
- Endpoint tạo phiên cho e2e đặt dưới `/api/__test__/*` (module `test-support`), thêm vào `TEST_ONLY_PUBLIC_ROUTES` nếu cần công khai khi `ENV=test`.
- Route đăng nhập đặt dưới `/api/auth/` để dùng binding `RATE_LIMIT_AUTH` (10/phút); thêm vào `PUBLIC_ROUTES` kèm lý do.
