# T08 · Schema D1 và repository

| | |
|---|---|
| Giai đoạn | M2 · Dữ liệu |
| Module | db |
| Phụ thuộc | T01 |
| Nhãn | — |
| Màn hình mẫu | — |
| Spec | ARCHITECTURE §5, spec §0–1 |

## Mục tiêu
Có schema và repository cho mọi bảng chính, migration sinh tự động.

## Phạm vi
- Drizzle schema: credentials, sessions, login_log, recovery_codes, profile_items, activities, laps, health_daily, checkins, plans (có inputs_snapshot, inputs_hash, engine_version, validation), workouts (có trace), proposals, insights (có raw_output, verification), push_subscriptions, shoes
- Repository cho auth (users, credentials, sessions, login_log, recovery_codes) và dữ liệu tập (profile_items, activities, laps, health_daily, sync_state). Bảng còn lại có schema; repository làm ở task dùng tới bảng đó (Penn duyệt 2026-12-08)
- Migration đầu tiên bằng `drizzle-kit generate`

## Ngoài phạm vi
- Logic nghiệp vụ

## Tiêu chí nghiệm thu
- [x] `wrangler d1 migrations apply --local` chạy sạch
- [x] Mọi truy vấn qua Drizzle, không có SQL ghép chuỗi
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Integration test CRUD cho từng repository trên D1 local

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Chuyển từ T04 (2026-12-06, Penn duyệt)
- Bước "D1 migrations" trong `.github/workflows/deploy.yml` chỉ chạy khi có file `apps/app/migrations/**/*.sql`. Đặt migration đúng thư mục này (hoặc sửa điều kiện `hashFiles`, hỏi Penn vì là `.github/`).
- Kiểm `migrations_dir` vẫn đúng khi wrangler đọc config do `@cloudflare/vite-plugin` sinh ra (`apps/app/.wrangler/deploy/config.json` trỏ tới `dist/vibe_run_planner/wrangler.json`).
- Migration chạy trước khi đưa Worker mới lên, nên phải tương thích ngược với Worker đang chạy.

### Hỏi đáp và quyết định (2026-12-08)
- Penn hỏi: đo lường lưu số nguyên mét/giây? có hỗ trợ mile? → Quyết định: khoảng cách và thời lượng lưu **REAL** (mét, giây) để không mất phần lẻ từ Garmin; hiển thị mile để T29 (ghi chú đã chuyển sang T29).
- Penn duyệt 8 đề xuất của planner:
  1. Thêm bảng `users` và `user_id` ở mọi bảng để sau mở cho nhiều người dùng.
  2. Thêm `sync_state` (theo user + nguồn garmin/intervals_icu) cho T09.
  3. Session chỉ lưu `id_hash`; recovery code lưu hash + salt + iterations; `login_log` không lưu IP.
  4. JSON lưu text, validate Zod khi đọc, sai trả `corrupt_row`.
  5. Repository trả `Result<T, RepoError>`; lọc theo `userId` cố định lúc tạo repo.
  6. Repository chỉ cho auth và dữ liệu tập; bảng plan/workout/proposal/insight/push có schema, repo làm ở task sau.
  7. `plans` có partial unique index: mỗi user chỉ một plan `active`.
  8. Thêm `drizzle-orm` 0.45 (Apache-2.0) và `drizzle-kit` 0.31 (MIT, dev). drizzle-kit kéo `esbuild` 0.18 chỉ dùng lúc sinh migration, không vào bundle Worker.
- Binding `DB` (`vibe-run-planner`) có `database_id` giữ chỗ. **Trước khi merge, Penn chạy `wrangler d1 create vibe-run-planner` rồi gửi id để thay**, nếu không bước migrate của CI sẽ lỗi.
- Test D1 chạy trong project `worker` (vitest pool Workers): `readD1Migrations` + `applyD1Migrations` áp migration trước mỗi file test.
- e2e chưa cần bảng vì chưa route nào dùng D1. **T06** (route đầu tiên dùng D1) thêm bước `wrangler d1 migrations apply DB --local` trước `pnpm dev` trong Playwright webServer.
