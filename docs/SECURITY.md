# Bảo mật

App chỉ có một người dùng, nhưng chứa dữ liệu sức khoẻ và token của Garmin và intervals.icu, và chạy trên internet công khai. Vì vậy mọi lớp bảo vệ đều bắt buộc.

## 1. Mô hình đe doạ (rút gọn)

| Đe doạ | Biện pháp | Test |
|---|---|---|
| Người lạ truy cập API | Mọi `/api/*` (trừ endpoint đăng nhập) cần phiên hợp lệ. Middleware mặc định chặn, route công khai phải khai báo trong allowlist | `e2e/security/auth.spec.ts`: gọi mọi route không có cookie phải nhận 401 |
| Dò mã khôi phục, spam đăng nhập | Turnstile + Workers rate limiting (theo IP và theo endpoint); sai 5 lần thì khoá 15 phút | Unit test middleware rate limit |
| CSRF | Cookie `SameSite=Strict`; kiểm header `Origin` khớp host cho mọi request khác GET | Test: POST với Origin lạ phải nhận 403 |
| Cướp phiên | Cookie `__Host-session`: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`; ID 256 bit; lưu hash trong D1; hết hạn 30 ngày; thu hồi được | Unit test thuộc tính cookie |
| XSS | React escape mặc định; cấm `dangerouslySetInnerHTML` (luật ESLint); CSP chặt (mục 2) | Semgrep rule + test header |
| Lộ token bên thứ ba | Token mã hoá AES-GCM bằng `TOKEN_ENC_KEY` trước khi lưu KV; không bao giờ trả token về client hay ghi vào log. Riêng API key cá nhân của intervals.icu là Cloudflare secret `INTERVALS_API_KEY` (Penn duyệt 2026-12-13, T18), chỉ gửi tới `https://intervals.icu` và không theo chuyển hướng | Unit test: log không chứa chuỗi token |
| Dữ liệu sức khoẻ gửi nhà cung cấp AI | Mặc định đi qua Cloudflare AI Gateway (tắt ghi prompt). Chưa có Gateway thì chỉ gọi thẳng `https://api.openai.com` khi `AI_PROVIDER` là `openai/<model>`: mất log, rate limit và chặn chi phí của Gateway, OpenAI nhận khối dữ liệu đã tính (Penn chọn 2026-12-18, T72). Đặt hạn mức chi tiêu cho key trên trang OpenAI. Không theo chuyển hướng, lỗi chỉ trả `ai_failed` | `review-writer.test.ts`, `env.test.ts` |
| Prompt injection từ dữ liệu | Ghi chú check-in, tên bài từ Garmin, file JSON import đều là **dữ liệu**. Đặt trong khối dữ liệu của prompt, không ghép vào phần chỉ dẫn. Output AI validate bằng Zod và qua bộ kiểm chứng (spec mục 11.4) | Test với ghi chú chứa "ignore previous instructions" |
| Web Push (T30) | Endpoint push do client gửi nên chỉ nhận HTTPS tới máy chủ push đã biết (Apple, FCM, Mozilla, Microsoft); kiểm lại trước mỗi lần gửi, không theo chuyển hướng: Worker không gọi URL tuỳ ý. Push **không kèm nội dung**: Apple/Google không nhận dữ liệu sức khoẻ; service worker lấy nội dung qua `/api/push/message` bằng cookie phiên. Endpoint đã thuộc người khác thì không ghi đè (409). Không ghi endpoint vào log. Đăng xuất thì gỡ đăng ký của máy. `VAPID_PRIVATE_KEY` là secret Penn tự đặt; thiếu thì tắt push | `notifications.test.ts`, `push-subscription-repo.test.ts`, `contracts.test.ts`, `e2e/notifications.spec.ts` |
| Import JSON độc hại | Zod schema chặt, giới hạn 256 KB, giới hạn số buổi; không `eval` | Unit test kích thước và schema |
| Tấn công qua file FIT | Giới hạn 10 MB, parse trong try/catch, timeout | Unit test file hỏng |
| Thư viện có lỗ hổng | `osv-scanner` trong CI; Dependabot hằng tuần | CI `security.yml` |
| Lộ secret vào git | `gitleaks` ở pre-commit và CI; `.dev.vars` trong `.gitignore`; hook chặn Claude đọc file secret | CI `security.yml` |
| Lộ secret qua bản build | Plugin Cloudflare chép `.dev.vars` vào bundle Worker để `vite preview` đọc. Plugin `apps/app/build/strip-dev-vars.ts` xoá bản chép ở mọi bản build trừ `CLOUDFLARE_ENV=test` (e2e cần giá trị test). Máy có `.dev.vars` thì phải có `.dev.vars.test`: thiếu thì wrangler lấy `.dev.vars` thật, và bản build e2e để secret thật trong `dist/` (chưa chặn, ghi ở T49). `scripts/assert-build-security.cjs` (chạy trong `check:build`, trước deploy) đỏ khi `dist/` có `.dev.vars*` hoặc `.env*`, hoặc `dist/client/.assetsignore` thiếu dòng `.dev.vars`. **Không chia sẻ, nén hay deploy tay thư mục `dist/` từ máy local**: chỉ CI deploy, từ runner sạch | `scripts/assert-build-security.test.mjs`, `apps/app/build/strip-dev-vars.test.ts` |
| Ai cũng tạo được passkey đầu tiên | Không có trang đăng ký. Passkey đầu tiên chỉ tạo được bằng `SETUP_TOKEN` dùng một lần; thêm thiết bị phải từ thiết bị đã đăng nhập | E2E đăng ký |

**Đã cài ở T06** (`apps/app/src/worker/modules/auth`):
- Passkey bằng `@simplewebauthn/server` (adapter `packages/adapters/src/webauthn`): `userVerification: 'required'`, `residentKey: 'required'`, `attestation: 'none'`; RP ID là host của request. Challenge 32 byte lưu ở bảng D1 `auth_challenges`, hạn 5 phút, tiêu thụ bằng `DELETE … RETURNING` nên chỉ dùng được một lần, gắn theo mục đích (`setup`, `login`, `add`) và theo người dùng. Khi đăng nhập, `userHandle` trong response (nếu có) phải là chủ passkey; passkey bị xoá giữa lúc xác minh và lúc ghi thì không cấp phiên.
- Thiết lập lần đầu: `SETUP_TOKEN` so trong thời gian hằng (`crypto.subtle.timingSafeEqual` trên SHA-256). Thiết lập đóng vĩnh viễn khi đã có người dùng: `bootstrapFirstUser` tạo người dùng, passkey và phiên trong một batch, với `INSERT … SELECT … WHERE NOT EXISTS`. Thiếu `SETUP_TOKEN` thì route thiết lập trả 404. Sau khi thiết lập xong nên xoá secret.
- Phiên: ID 32 byte base64url, D1 chỉ lưu SHA-256; cookie được kiểm bằng Zod (`SessionCookieValueSchema`) trước khi hash. Hết hạn tuyệt đối 30 ngày; đăng xuất, thu hồi từng phiên và "đăng xuất mọi thiết bị khác" có hiệu lực ngay (request sau trả 401).
- Thêm passkey chỉ từ phiên đã đăng nhập (`/api/account/*`). Không xoá được passkey cuối cùng.
- Body của `/api/auth/*` và `/api/account/*` giới hạn 16 KB; body sai trả 400 `invalid_body`. Nhật ký đăng nhập ghi `ok`/`fail`, không ghi credential hay cookie.
- Endpoint e2e: `/api/__test__/session` (tạo phiên không qua passkey) và `/api/__test__/reset-auth`, chịu ba lớp chặn test-only ở mục 2.

## 2. Header bảo mật (middleware `security-headers`)

```
Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com;
  style-src 'self'; font-src 'self';
  img-src 'self' data: blob:; connect-src 'self'; frame-src https://challenges.cloudflare.com;
  worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
Strict-Transport-Security: max-age=63072000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
Cross-Origin-Opener-Policy: same-origin
```

Font: Be Vietnam Pro và JetBrains Mono tự host trong `apps/app/public/fonts` (T02), nên CSP không có domain Google. Component trong `packages/ui` không dùng thuộc tính `style` inline.

**Đã cài ở T05** (`apps/app/src/worker/middleware/security-headers.ts`):
- `style-src 'self'`: đã bỏ `'unsafe-inline'`. Nếu Turnstile (T07) cần thì nới lại và ghi lý do.
- Zod v4 mặc định dò `new Function('')` để bật JIT, gây vi phạm `script-src` trên trình duyệt. `packages/contracts/src/zod-config.ts` đặt `z.config({ jitless: true })` (T06).
- Header đặt cho mọi response, kể cả HTML và asset (`run_worker_first: true`); `/api/*` thêm `Cache-Control: no-store`.
- Chỉ khi chạy `vite dev` **và** `ENV` khác `production`, `script-src` và `style-src` có thêm `'unsafe-inline'` (react-refresh và `<style>` của Vite). Cờ dev là `import.meta.env.DEV`, Vite thay bằng hằng `false` lúc build. `e2e/security/headers.spec.ts` kiểm CSP thật trên bản build.
- Endpoint test-only có ba lớp chặn: chỉ công khai khi `ENV=test` (`require-session`), route trả 404 ngoài `ENV=test` (`test-support`), và khi `ENV=test` Worker từ chối mọi host không phải `localhost`/`*.test` (`request-context`). Thêm vào đó `env.test` tắt `workers_dev`/`preview_urls`, và `scripts/assert-build-security.cjs` (trong `check:build`, chạy ngay trước bước đưa lên) chặn bản build có `ENV` khác `production`.

**Cache HTTP ở T50.** Header bảo mật vẫn áp cho các response tĩnh, kể cả lỗi và 304.

| Response | `Cache-Control` |
|---|---|
| `/api` và `/api/*`, kể cả 401/404/429 và lỗi | `no-store` mặc định |
| ASSETS trả file 2xx trong `/assets/`, trừ HTML | `public, max-age=31536000, immutable` |
| ASSETS trả file 2xx trong `/fonts/` hoặc `/pwa/`, trừ HTML | `public, max-age=2592000` |
| ASSETS trả HTML (gồm SPA fallback), `/sw.js`, `/manifest.webmanifest`, file tĩnh khác hoặc mã ngoài 2xx trừ 304 | `no-cache` |
| ASSETS trả 304 | Bỏ `Cache-Control` (trình duyệt giữ chính sách của bản đã cache) |

## 3. Checklist cho subagent `security-reviewer`

Với mỗi diff, trả lời có hoặc không, kèm dòng code làm bằng chứng:

1. Route mới có nằm sau middleware phiên không? Nếu công khai thì đã có trong allowlist và có lý do chưa?
2. Mọi input (body, query, params, header dùng cho logic) đã validate bằng Zod chưa?
3. Có dữ liệu nhạy cảm (token, dữ liệu sức khoẻ, cookie) nào bị log hay trả về client không?
4. Có `dangerouslySetInnerHTML`, `eval`, `new Function`, hay URL ghép chuỗi tới dịch vụ ngoài không?
5. Truy vấn D1 có tham số hoá không (Drizzle hoặc `.bind()`)? Có chuỗi SQL ghép tay không?
6. Request khác GET có qua kiểm Origin không?
7. Prompt gửi AI có tách phần chỉ dẫn khỏi dữ liệu người dùng không? Output AI có validate không?
8. Service worker có cache response chứa cookie, auth hay dữ liệu cá nhân ngoài danh sách cho phép không?
9. Có thư viện mới không? Nếu có thì giấy phép, số lần tải, lần cập nhật gần nhất ra sao?
10. Có secret hay khoá nào bị hard-code không?

Mỗi phát hiện ghi mức: **Critical / High / Medium / Low**, kèm cách sửa.

## 4. Quét tự động

| Công cụ | Ở đâu | Chặn merge khi |
|---|---|---|
| gitleaks | pre-commit (lefthook) và CI | Có phát hiện |
| osv-scanner | CI mỗi PR và hằng tuần | Có lỗ hổng High hoặc Critical |
| semgrep (`p/typescript`, `p/react`, `p/owasp-top-ten` và rule riêng trong `.semgrep/`) | CI | Có phát hiện mức ERROR |
| Test bảo mật e2e (`e2e/security/*`) | CI | Test đỏ |
