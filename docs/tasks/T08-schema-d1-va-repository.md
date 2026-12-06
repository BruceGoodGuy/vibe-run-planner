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
- Repository cho từng bảng, cài đặt các port định nghĩa trong service
- Migration đầu tiên bằng `drizzle-kit generate`

## Ngoài phạm vi
- Logic nghiệp vụ

## Tiêu chí nghiệm thu
- [ ] `wrangler d1 migrations apply --local` chạy sạch
- [ ] Mọi truy vấn qua Drizzle, không có SQL ghép chuỗi
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Integration test CRUD cho từng repository trên D1 local

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
