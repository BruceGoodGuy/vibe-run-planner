# Test

## Các tầng

| Tầng | Công cụ | Chạy ở đâu | Bắt buộc cho |
|---|---|---|---|
| Unit (domain) | Vitest | Node, không mạng | Mọi hàm trong `packages/domain`, mục tiêu ≥ 90% nhánh. Test cũng không import module Node: dữ liệu đối chiếu (ví dụ số liệu VDOT O2) sinh thành file `.ts` có kiểu trong package, không đọc `docs/` (lint chặn) |
| Golden fixtures | Vitest | Node | Engine: 12 hồ sơ mẫu ra đúng plan kỳ vọng, so khớp từng byte |
| Property-based | Vitest + fast-check | Node | Engine: mọi plan sinh ra đều qua V01–V15. Ngẫu nhiên **chỉ** có trong test |
| Integration (worker) | Vitest + `@cloudflare/vitest-plugin` | Runtime Workers, D1 local | Route, middleware, repository |
| E2E | Playwright | Chromium (desktop), WebKit (iPhone) | Mọi màn hình và luồng chính |
| Accessibility | `@axe-core/playwright` | Trong E2E | Mọi màn hình: không có vi phạm `serious` hoặc `critical` |
| Bảo mật | Playwright + Vitest | CI | Xem `docs/SECURITY.md` |
| PWA | Playwright | CI | Xem `docs/PWA.md` |

## Profile Playwright

| Tên | Engine | Viewport | Ghi chú |
|---|---|---|---|
| `iphone-14-pro-max` | WebKit | 430 × 932, DPR 3, touch | Thiết bị chính |
| `desktop` | Chromium | 1280 × 900 | |
| `auth-setup` | Chromium | Desktop Chrome | Chỉ `e2e/auth-setup.spec.ts`; chạy trước hai profile trên (`dependencies`). Xoá hết người dùng rồi thiết lập bằng `SETUP_TOKEN` + passkey ảo (T06) |

## Quy ước

- **Selector:** ưu tiên `getByRole` và `getByLabel`. `data-testid` chỉ dùng khi không có role phù hợp. Đây cũng là cách kiểm accessibility.
- **Cô lập:** mỗi test tự tạo dữ liệu qua endpoint test-only, chỉ bật khi `ENV=test`. Không phụ thuộc thứ tự chạy.
- **Ngoài ứng dụng:** Garmin, intervals.icu và AI được giả lập bằng fake adapter (inject qua `ENV=test`). **Không gọi dịch vụ thật trong test.**
- **Đăng nhập trong E2E:** dùng virtual authenticator của Chromium (CDP `WebAuthn.addVirtualAuthenticator`). Profile WebKit dùng phiên tạo sẵn qua endpoint test-only.
- **Thời gian:** đóng băng bằng `page.clock` (Playwright) và `Clock` giả trong worker. Ngày mẫu là thứ Năm 17/12/2026, giống trên canvas.
- **Test không ổn định (flaky):** không được thêm `retry` để che. Phải tìm nguyên nhân.
- **Hai server e2e** (`playwright.config.ts`): `pnpm dev` ở cổng 5173 cho màn hình và luồng; bản build production (`vite preview`, `PREVIEW_URL` cổng 4173 trong `e2e/helpers/urls.ts`) cho `e2e/security/*`, vì ở dev CSP phải nới cho Vite. Cả hai chạy với `CLOUDFLARE_ENV=test` (khối `env.test`: `ENV=test`, rate limit nới).
- **`ENV=test` trên máy local:** khi có `apps/app/.dev.vars`, Wrangler dùng file đó thay cho `vars` của `env.test`. Cần thêm `apps/app/.dev.vars.test` (sao từ `.dev.vars.test.example`; `scripts/bootstrap.sh` tự làm). CI không có `.dev.vars` nên không cần.
- **Đăng nhập trong E2E (T06):** `signInForTest` trong `e2e/helpers/auth.ts` gọi `/api/__test__/session`. Playwright WebKit không gửi cookie `Secure` tới `http://localhost`, và nạp lại cookie `secure: false` chỉ chạy trên Windows, không chạy trên Linux (CI). Vì vậy với WebKit, helper chặn request `/api/*` của trang và gửi lại bằng `route.fetch` kèm cookie phiên; Chromium dùng nguyên cookie thật. Thuộc tính cookie thật được kiểm ở `e2e/security/session-cookie.spec.ts` (bản preview).
- **D1 trong E2E:** `webServer` chạy `wrangler d1 migrations apply DB --local --env test` trước khi khởi động server (bản preview dùng `--persist-to .wrangler/state-preview`). `.dev.vars.test` trên máy phải có `SETUP_TOKEN` trùng `E2E_SETUP_TOKEN`.
- **D1 trong integration:** vitest pool Workers chỉ cô lập D1 theo file, không theo test. Test cần bảng `users` trống gọi `resetAllUsers` (`@run-planner/db/testing`) trong `beforeEach`.
- **Integration Worker:** gọi app bằng `app.request(path, init, fakeEnv(...))` (`src/worker/testing/fake-env.ts`) để không phụ thuộc `.dev.vars` trên máy.

## Lệnh

```bash
pnpm test                    # unit + integration
pnpm test:golden             # golden fixtures của engine
pnpm golden:update           # xem hồ sơ thay đổi và xác nhận ghi JSON
pnpm test:e2e e2e/auth.spec.ts   # ở máy: file liên quan, cả hai profile
pnpm test:e2e                # toàn bộ, thường để CI chạy (3 phần song song)
pnpm test:e2e --ui           # chế độ xem để debug
pnpm exec playwright show-report
```

## Golden fixtures của engine

Các hồ sơ đầu vào nằm trong `packages/test-fixtures/src/profiles/`. Test sinh plan và kết quả V01–V15 hai lần, so từng byte với nhau và với JSON đã commit trong `packages/test-fixtures/src/golden/expected/`.

Khi chủ động đổi kết quả engine, tăng `ENGINE_VERSION` rồi chạy `pnpm golden:update`. Lệnh sinh JSON trong thư mục tạm, liệt kê hồ sơ thay đổi và hỏi `y/N` trước khi ghi. Trong môi trường không có TTY, dùng `pnpm golden:update --yes` kể cả khi chỉ kiểm tra và không có file nào đổi. Lệnh từ chối ghi khi phiên bản của một hồ sơ thay đổi chưa tăng. Xem diff JSON và chạy lại `pnpm test:golden` trước khi commit.

Lệnh kiểm lại nội dung đã đọc sau khi xác nhận, rồi thay từng JSON từ tệp tạm trên cùng ổ đĩa. Nếu tiến trình bị dừng cưỡng bức lúc ghi, chỉ dọn thư mục `.golden-update` trong thư mục golden sau khi tiến trình đã dừng hẳn.
