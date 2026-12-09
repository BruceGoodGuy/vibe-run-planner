# T37 · CI kiểm dung lượng file nhị phân

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | công cụ (`.github/workflows/ci.yml`, `scripts/check-binary-size.mjs`) |
| Phụ thuộc | T36 |
| Nhãn | security |
| Màn hình mẫu | — |
| Spec | `AGENTS.md` mục Quy ước (file nhị phân) |

## Mục tiêu
Luật dung lượng file nhị phân của T36 chặn được cả trên CI, không chỉ ở máy. Hiện job `check` clone nông nên không có `origin/main`, và script chỉ cảnh báo rồi cho qua.

## Phạm vi
- Job `check` trong `.github/workflows/ci.yml` có `origin/main` để tính merge-base: `fetch-depth: 0` ở bước checkout, hoặc fetch riêng `main` với độ sâu đủ dùng. Giữ `persist-credentials: false`.
- `scripts/check-binary-size.mjs`: khi chạy trên CI (`CI=true`) mà không có `origin/main` thì báo lỗi, không cho qua, để cấu hình CI sai không âm thầm tắt luật. Ở máy vẫn chỉ cảnh báo.
- Cập nhật câu "CI clone nông nên hiện chỉ cảnh báo" trong `AGENTS.md`.

## Ngoài phạm vi
- Workflow `deploy.yml`, `security.yml` (không chạy `pnpm check`).
- Đổi ngưỡng 500 KB và 3 MB.

## Tiêu chí nghiệm thu
- [ ] Trên PR, log CI có dòng `OK: … file nhị phân mới` (không còn "Cảnh báo: Không có origin/main").
- [ ] PR thử có file nhị phân quá ngưỡng thì job `check` đỏ (thử trên nhánh nháp, xoá sau).
- [ ] `CI=true` mà không có `origin/main` thì script thoát mã 1 (unit test).
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test cho nhánh `CI=true` không có `origin/main`.

## Ghi chú
_Agent điền khi làm._

- Tạo 2026-12-09 từ review T36 (security-reviewer, Medium). Penn: "có, tạo task thêm fetch-depth cho CI". Sửa `.github/` thuộc luật 3: plan phải được Penn duyệt riêng.
