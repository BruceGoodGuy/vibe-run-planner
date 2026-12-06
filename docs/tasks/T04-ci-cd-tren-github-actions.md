# T04 · CI/CD trên GitHub Actions

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | ci |
| Phụ thuộc | T01 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | TESTING.md, SECURITY.md §4 |

## Mục tiêu
Mỗi PR tự chạy đủ kiểm tra; merge vào `main` thì tự deploy sau khi Penn bấm duyệt.

## Phạm vi
- Bật các workflow có sẵn trong `.github/workflows/` (ci, security, deploy) và sửa cho khớp script thật
- Cache pnpm store và trình duyệt Playwright
- Upload báo cáo Playwright khi test đỏ
- Environment `production` có required reviewer là Penn; deploy chạy `wrangler d1 migrations apply --remote` rồi `wrangler deploy`
- Branch protection cho `main`: cần CI xanh (hướng dẫn hoặc dùng `gh api`, hỏi Penn trước khi bật)

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] PR mẫu chạy xanh cả 3 job
- [ ] Deploy thử thành công lên `run-planner.<subdomain>.workers.dev`
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Chạy thử workflow trên PR của task này

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._
