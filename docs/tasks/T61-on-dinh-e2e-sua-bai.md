# T61 · Ổn định e2e "sửa một bài của plan đang áp dụng"

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | e2e |
| Phụ thuộc | — |
| Nhãn | — |
| Màn hình mẫu | — |
| Spec | spec §8 (V04) |

## Mục tiêu
Test `e2e/plans.spec.ts` "sửa một bài của plan đang áp dụng, chỉ lưu được khi đạt quy tắc" đỏ trên `main` và trên CI của mọi PR từ 2026-12-17, chặn merge.

Nguyên nhân: plan trong test sinh theo ngày thật. Với ngày 2026-12-17, km tuần 5 sát ngưỡng V04 (tăng km trong 2 tuần < 30%). Bước "sửa hợp lệ" của test đặt đoạn biến tốc còn 400 m, làm km tuần 5 giảm, nên tuần 7 tăng 31,2% và V04 chặn. Engine chặn đúng, test chọn cách sửa phụ thuộc ngày.

## Phạm vi
- Bước sửa hợp lệ của test giữ nguyên quãng đường gốc của đoạn biến tốc (đọc trước khi sửa), vẫn thử 9000 m (bị chặn), ô trống (báo lỗi) và nút tăng giảm.

## Ngoài phạm vi
- Đổi engine hay quy tắc V04.

## Tiêu chí nghiệm thu
- [x] Test xanh ở máy (Chromium, iPhone 430 × 932 và desktop); CI chờ chạy.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` (PASS)

## Test bắt buộc
- Chạy lại `e2e/plans.spec.ts` trên cả hai profile.

## Ghi chú
_Agent điền khi làm._

### Penn duyệt lượt 1 ngày 2026-12-17

Agent tạo task khi gặp lỗi lúc làm T60. Penn cho phép làm tuần tự và chỉ hỏi khi thật cần; thay đổi chỉ ở test, không tắt hay bỏ bước kiểm nào.

### Kết quả

Đọc đơn vị và giá trị gốc của đoạn biến tốc trước khi sửa, thử 9000 m (V14 chặn), ô trống (báo lỗi), nút tăng giảm, rồi khôi phục đúng đơn vị và giá trị gốc trước khi đổi tên bài. Quãng đường không đổi nên kết quả không còn phụ thuộc ngày chạy test.
