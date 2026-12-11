# T49 · Chặn `.dev.vars` lọt vào bản build

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | scripts, apps/app (build), docs |
| Phụ thuộc | T05 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | — (docs/SECURITY.md) |

## Mục tiêu
Phát sinh từ review bảo mật T15 (Penn duyệt tạo task 2026-12-10): plugin Cloudflare của Vite chép `.dev.vars` vào `dist/vibe_run_planner/` khi build. Hiện rủi ro thấp (không nằm trong `dist/client`, `.assetsignore` đã liệt kê `.dev.vars`, `dist/` bị gitignore, CI build trên runner sạch), nhưng cần chặn cứng phòng plugin đổi hành vi.

## Phạm vi
- `scripts/assert-build-security.cjs`: fail khi `dist/client` có file `.dev.vars*` hoặc `.env*`, hoặc khi `dist/client/.assetsignore` thiếu dòng `.dev.vars`.
- Sau `pnpm build` ở máy local: xoá bản chép `.dev.vars*` trong bundle Worker (`dist/vibe_run_planner/`), hoặc chứng minh không cần.
- `docs/SECURITY.md`: ghi không chia sẻ, nén hay deploy tay thư mục `dist/` từ máy local.

## Ngoài phạm vi
- Đổi cách deploy của CI.

## Tiêu chí nghiệm thu
- [x] Có test chứng minh script đỏ khi `dist/client` chứa `.dev.vars` giả hoặc `.assetsignore` thiếu dòng
- [x] Không agent nào đọc nội dung `.dev.vars` thật khi làm task (dùng file giả trong thư mục tạm)
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Unit test cho script kiểm build với thư mục `dist` giả

## Ghi chú
Plan duyệt 2026-12-11. Câu trả lời của Penn:
1. Assert đỏ cả khi `dist/vibe_run_planner/` có `.dev.vars*` hoặc `.env*` (không chỉ `dist/client`): có.
2. Phương án A: plugin Vite `apps/app/build/strip-dev-vars.ts` xoá bản chép khi build không phải `CLOUDFLARE_ENV=test` (e2e chạy `vite preview` cần bản chép giá trị test). Thêm `apps/app/build/**/*.test.ts` vào project `unit`.
3. Kiểm tay: Penn cho tạo `.dev.vars` giả. Thực tế worktree chính đã có `apps/app/.dev.vars` thật nên không tạo file giả (sẽ ghi đè); chạy `pnpm check:build` rồi chỉ liệt kê tên file trong `dist/`, không đọc nội dung. File giả chỉ dùng trong unit test, ở thư mục tạm.
4. Cảnh báo khi build `CLOUDFLARE_ENV=test` mà thiếu `.dev.vars.test`: để sau, ngoài phạm vi.

Kết quả:
- Kiểm tay trên máy có `.dev.vars` thật: sau `pnpm check:build`, `dist/vibe_run_planner/` chỉ còn `index.js`, `index.js.map`, `wrangler.json`. Sau `pnpm test:e2e` (build `CLOUDFLARE_ENV=test`) thì bản chép còn, đúng thiết kế.
- security-reviewer ĐẠT. Đã sửa theo các mục Low: regex không phân biệt hoa thường; symlink trong `dist/` cũng báo lỗi. Mục "máy thiếu `.dev.vars.test`" ghi vào SECURITY.md, chưa chặn (câu 4).
- Để sau (gợi ý review, không bắt buộc): quét nội dung `dist/` bằng gitleaks trong `check:build` (secret inline vào JS thì assert theo tên file không bắt được); plugin strip xoá mọi tên khớp mẫu thay vì chỉ `.dev.vars`.
