# Kiến trúc Run Planner

## 1. Tổng quan

- **Hình thức:** modular monolith. Một Cloudflare Worker phục vụ cả API (Hono) lẫn React PWA (static assets). Deploy bằng một lệnh.
- **Hạ tầng:** dùng URL mặc định của Cloudflare là `vibe-run-planner.khoauth.workers.dev`, để chi phí bằng 0.
- **Cảnh báo về tên miền:** passkey gắn với hostname. **Không đổi tên Worker `vibe-run-planner` hay subdomain sau khi đã đăng ký passkey đầu tiên**, vì đổi là mọi passkey mất hiệu lực.

```
Penn (PWA trên iPhone)
   │  HTTPS
   ▼
Cloudflare Worker "vibe-run-planner"
   ├─ static assets: React PWA (service worker, manifest)
   ├─ /api/*  Hono  ──►  D1 (dữ liệu) · R2 (file FIT) · KV (token mã hoá)
   │                ──►  intervals.icu  ──►  Garmin Connect ──► đồng hồ
   │                ──►  AI Gateway (hoặc thẳng OpenAI)  ──►  nhà cung cấp AI
   └─ scheduled (Cron)  ◄── kéo dữ liệu từ Garmin
```

## 2. Cấu trúc repo (pnpm workspaces)

```
apps/
  app/
    src/worker/
      index.ts                 # gắn route, scheduled handler
      middleware/              # session, origin check, security headers, rate limit
      lib/                     # env (Zod), log có che dữ liệu, port SessionVerifier, kiểu AppEnv
      testing/                 # env giả cho test integration (chỉ file *.test.ts import)
      modules/<module>/
        routes.ts              # Hono route: validate bằng Zod rồi gọi service
        service.ts             # use-case: điều phối domain + repository + adapter
        index.ts               # export public của module
    src/web/
      app/                     # router, providers, layout có tab bar
      features/<module>/       # màn hình, hook TanStack Query, component riêng
      pwa/                     # đăng ký service worker, banner cập nhật, hướng dẫn cài
    migrations/                # D1 migrations (sinh bằng drizzle-kit)
    wrangler.jsonc
packages/
  domain/       # LÕI THUẦN. plan engine, VDOT, validator, chỉ số sau buổi chạy
  contracts/    # schema Zod + type: API DTO, Plan, Workout, Insight, ImportPlan
  db/           # Drizzle schema + repository (cài đặt các port của service)
  adapters/     # garmin/, intervals-icu/, ai/, push/, weather/
  ui/           # design system Swiss Athletic Telemetry (React)
  test-fixtures/# hồ sơ mẫu + plan kỳ vọng (golden fixtures), file FIT mẫu
e2e/            # Playwright
docs/
```

## 3. Các tầng và quy tắc phụ thuộc

```
web/features ──► contracts, ui
worker/routes ──► service ──► domain, contracts
                       └──► ports (interface) ◄── db, adapters (cài đặt)
domain ──► contracts (CHỈ có vậy)
test-fixtures ──► domain, contracts (test đọc file FIT thật: thêm adapters)
```

**Được kiểm tự động bằng `dependency-cruiser`** (`pnpm check`):

| Quy tắc | Lý do |
|---|---|
| `packages/domain` không import gì ngoài `packages/contracts` và thư viện thuần (không có `fetch`, `crypto.randomUUID`, `Date.now`) | Đảm bảo tính tất định và test được không cần mạng |
| Test trong `packages/domain` chỉ import domain, contracts, test-fixtures, Vitest và fast-check | Giữ test độc lập với Worker, DB và adapter |
| Module A không import file nội bộ của module B, chỉ được import qua `modules/B/index.ts` | Module độc lập, dễ bảo trì |
| `web` không import `worker`, `db`, `adapters` | Không lộ code server ra client |
| `adapters` không import `domain` | Adapter chỉ chuyển đổi dữ liệu, không chứa nghiệp vụ |
| Không có vòng phụ thuộc | |

`packages/test-fixtures` dùng contracts để parse hồ sơ và dùng domain để sinh plan kỳ vọng. Test đối chiếu file FIT thật (T10) dùng thêm bộ giải mã của adapters. Chỉ test dùng package này.

**Ports & adapters:** service chỉ biết interface, ví dụ `ActivitySource`, `WorkoutSink`, `InsightWriter`, `WeatherSource`, `Clock`, `IdGenerator`. Phần cài đặt nằm ở `adapters/` và `db/`, gắn vào service ở `worker/index.ts` (composition root). Test dùng bản giả (fake) cho các port.

## 4. Module

| Module | Trách nhiệm | Port chính |
|---|---|---|
| `auth` | Passkey, phiên đăng nhập, mã khôi phục, nhật ký đăng nhập | `SessionRepo`, `CredentialRepo`, `Mailer` |
| `profile` | Dữ liệu lập plan, hạn dùng của từng mục, cổng chặn khi thiếu (spec mục 1) | `ProfileRepo`, `ActivityStats` |
| `engine` | Bọc `packages/domain`: sinh plan, kiểm tra, truy vết | (chỉ domain) |
| `plans` | Plan thường, Crazy mode, import JSON, danh sách plan, kích hoạt | `PlanRepo` |
| `sync` | Kéo Garmin (cron), đọc FIT, ghép buổi với kế hoạch, đẩy bài lên intervals.icu | `ActivitySource`, `WorkoutSink`, `BlobStore` |
| `analysis` | Chỉ số sau buổi chạy, so với kế hoạch, check-in RPE (spec mục 11) | `ActivityRepo`, `CheckinRepo` |
| `insights` | Gọi AI, kiểm chứng nhận định, lưu bản gốc | `InsightWriter`, `InsightRepo` |
| `readiness` | Điểm sẵn sàng, điều chỉnh theo HRV và đau (spec mục 5) | `HealthRepo` |
| `proposals` | Đề xuất chỉnh plan, duyệt hoặc từ chối, áp dụng | `ProposalRepo` |
| `notifications` | Web Push (T30): đăng ký, nhắc bài 6:00 (cron 23:00 UTC), nhắc check-in sau lượt kéo dữ liệu, nội dung qua `/api/push/message` | `sendPush` (VAPID bằng Web Crypto), repo `pushSubscriptions` |

## 5. Dữ liệu và trạng thái

- **D1 qua Drizzle.** Schema ở `packages/db/src/schema/`. Migration sinh bằng `pnpm --filter @run-planner/db db:generate` vào `apps/app/migrations/` và **không bao giờ sửa migration đã commit**.
- **Migration phải tương thích ngược:** CI áp migration trước khi đưa Worker mới lên, nên Worker đang chạy phải vẫn chạy được trên schema mới (thêm cột nullable/có default, không đổi tên hay xoá cột trong cùng một lần phát hành).
- **Quy ước lưu:** id là UUID dạng text; thời điểm là UTC ISO-8601 (text); ngày địa phương là `YYYY-MM-DD`; khoảng cách lưu mét, thời lượng lưu giây, đều REAL; JSON lưu text và được validate bằng Zod khi đọc (sai thì repo trả `corrupt_row`). Đơn vị hiển thị (km/mile) là việc của UI, không đổi cách lưu.
- **Đa người dùng:** mọi bảng dữ liệu có `user_id` (FK, xoá theo user). Repository nhận `userId` khi tạo (`repos.forUser(userId)`) và lọc mọi truy vấn theo nó; chỉ `authLookup` (tra credential, session, ghi log đăng nhập) chạy trước khi biết user. Bảng con trỏ tới bảng cha bằng **FK ghép `(id, user_id)`**, nên DB tự chặn tham chiếu chéo người dùng. Ngoài `packages/db` chỉ dùng `createRepos`, không chạm Drizzle hay D1 thô (ESLint chặn).
- **Giới hạn D1:** tối đa 100 tham số mỗi câu lệnh (miniflare không áp, test local không bắt được). Insert nhiều dòng phải chia nhóm qua `chunkRows`.
- **Không lưu bí mật thô:** session lưu `id_hash`, recovery code lưu hash + salt, log đăng nhập không lưu IP.
- **Plan lưu `inputs_snapshot`, `inputs_hash`, `engine_version`** và kết quả validator (spec mục 0).
- **Thời gian:** lưu UTC ISO-8601. Hiển thị theo `Asia/Ho_Chi_Minh`. Domain nhận `today` dạng `LocalDate` qua tham số.
- **Client:** TanStack Query cho dữ liệu server. IndexedDB (qua `idb`) cho cache offline và hàng đợi check-in.

## 6. Xử lý lỗi và log

- Domain và service trả về `Result<T, DomainError>`. Route đổi lỗi thành HTTP theo dạng `{ error: { code, message } }`.
- Log dạng JSON, không chứa token, nội dung FIT hay dữ liệu sức khoẻ thô. Có `requestId` cho mỗi request.

## 7. Cấu hình và secret

- **Binding** khai báo trong `wrangler.jsonc`: `DB` (D1), `FILES` (R2), `TOKENS` (KV), `RATE_LIMIT_API` và `RATE_LIMIT_AUTH` (rate limiting, T05), `ASSETS`.
- **Biến thường** (`vars`): `ENV` = `production` | `development` | `test`. Khối `env.test` chỉ dùng cho e2e (`CLOUDFLARE_ENV=test`), không bao giờ đưa lên; `scripts/assert-build-security.cjs` chặn bản build không phải `production`.
- `run_worker_first: true`: mọi request (cả HTML, asset) qua Worker để middleware đặt header bảo mật; Worker chuyển phần không phải `/api` cho `ASSETS`.
- **Secret** đặt bằng `wrangler secret put`, local nằm trong `.dev.vars` (không commit, Claude không được đọc):
  - `SETUP_TOKEN`, `TOKEN_ENC_KEY`, `GARMIN_*`, `INTERVALS_API_KEY`, `AI_GATEWAY_*`, `VAPID_*`, `TURNSTILE_SECRET`.
- **Cron** (`triggers`, T18): mỗi 30 phút gửi bài trong 14 ngày tới lên intervals.icu và thử lại bài lỗi. Cùng phần code đó chạy qua `waitUntil` ngay sau khi kích hoạt plan hoặc sửa bài. `INTERVALS_API_KEY` là key của một người, nên Worker chỉ dùng khi `ENV=production` và app có đúng một người dùng.
- Mọi biến môi trường được parse bằng Zod ở đầu mỗi request (middleware `request-context`; Workers không có bước khởi động có `env`). Thiếu hoặc sai biến thì trả 500 `misconfigured`, log chỉ ghi tên biến.

## 8. Quy ước đặt tên

- File `kebab-case.ts`, component `PascalCase.tsx`, hàm `camelCase`.
- Mỗi module có `index.ts` export public; không export ngầm.
- Test nằm cạnh code: `*.test.ts`. E2E nằm trong `e2e/<feature>.spec.ts`.
