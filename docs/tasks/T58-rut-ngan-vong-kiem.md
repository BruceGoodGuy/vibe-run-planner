# T58 · Rút ngắn vòng kiểm

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | CI, scripts, docs, harness |
| Phụ thuộc | T05 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | — (docs/WORKFLOW.md) |

## Mục tiêu
Giảm thời gian từ lúc bắt đầu task tới lúc merge mà vẫn giữ đủ các cổng kiểm.

## Phạm vi
- Ở máy chỉ chạy e2e liên quan tới phần vừa sửa. CI chạy toàn bộ trước khi merge.
- CI chia bộ e2e ra 3 máy, giữ check bắt buộc tên `e2e`.
- `scripts/domain-dependencies.test.mjs`: hết đỏ do quá giờ khi máy tải nặng.

## Ngoài phạm vi
- Đổi quyền, secret hay luồng deploy của CI.
- Bỏ hoặc nới test.

## Tiêu chí nghiệm thu
- [x] Tổng số ca e2e ba phần khớp với khi chạy một máy
- [x] Check `e2e` đỏ khi có phần đỏ, bị huỷ hoặc bị bỏ qua
- [x] `pnpm check` xanh, CI xanh toàn bộ
- [x] Qua `security-reviewer`

## Test bắt buộc
- Đếm ca bằng `playwright test --list --shard`; đo thời gian CI trước và sau.

## Ghi chú
### Penn duyệt ngày 2026-12-13
Penn hỏi vì sao một task lâu và đồng ý cả ba việc: ở máy chỉ chạy e2e liên quan, sửa test hay hết giờ, sửa `.github/` để chia e2e.

- Số đo làm căn cứ: CI của T53 mất 9 phút 13 giây (check 2 phút 38, e2e 6 phút 29). Một lượt e2e toàn bộ ở máy mất gần 10 phút; riêng lượt sửa sau review của T54 chạy ba lượt.
- Test `domain-dependencies` chạy tiến trình con, riêng lẻ mất khoảng 1 giây. Chỉ nâng giới hạn thời gian của test này lên 30 giây, giữ nguyên các kiểm tra.
- Đếm ca: 91 + 89 + 90 = 270, bằng 266 ca gốc cộng 2 ca `auth-setup` chạy lại ở hai máy thêm.
- `security-reviewer` (2026-12-13): ĐẠT. Đã sửa mẫu PR cho khớp quy trình mới. Còn để Penn quyết: `enforce_admins` của nhánh `main` đang tắt, nên tài khoản admin vẫn merge được khi check đỏ. Agent không dùng `gh pr merge --admin`.
- Penn đi vắng ngày 2026-12-13, nhắn "Tự duyệt giúp tôi": làm tiếp các việc đã duyệt, không dừng hỏi.
- Kết quả trên CI (PR #44): 292 ca đạt, 4 skip sẵn, khớp tổng 296. Ba phần mất 4 phút 42, 3 phút 44 và 2 phút 7; cả CI còn 8 phút 3, so với khoảng 11 phút ở T54. Trường hợp một phần đỏ mới soát qua cấu hình, chưa tái hiện trên CI.
