# T37 · CI kiểm dung lượng file nhị phân

## Hiểu task

Job `check` trên pull request cần chạy cùng bộ kiểm dung lượng với máy local. CI phải báo lỗi nếu thiếu dữ liệu để tính merge-base với `origin/main`.

## File sẽ tạo hoặc sửa

- `.github/workflows/ci.yml` — đặt `fetch-depth: 0` ở bước checkout của job `check`. Giữ `persist-credentials: false`, quyền đọc và phiên bản action đã pin.
- `scripts/check-binary-size.mjs` — khi `CI=true`, thiếu `origin/main` hoặc không tính được merge-base thì thoát mã 1 với lỗi rõ ràng. Chế độ local vẫn cảnh báo như T36.
- `scripts/check-binary-size.test.mjs` — thêm ca chạy CLI với repo tạm có ref, thiếu ref hoặc thiếu tổ tiên chung.
- `AGENTS.md` — cập nhật mô tả gate CI của T36.

## Test

- Unit test đúng biên 500 KiB mỗi file và 3 MiB mỗi nhánh, vượt từng biên, thiếu merge-base ở CI và local.
- Kiểm trên GitHub sau khi duyệt. PR bình thường phải in dòng `OK`. PR thử với file tổng hợp vượt 500 KiB đúng một byte phải đỏ ở job `check`.
- Chạy `pnpm check`, `pnpm test:e2e` và security review. Xác nhận event vẫn là `pull_request` và nội dung PR không có quyền ghi.

## Rủi ro và điểm chưa rõ

- Checkout đầy đủ có thể làm CI chậm hơn. Đo thời gian đổi bước checkout và chỉ áp dụng ở job `check`.
- File nhị phân đã push có thể còn trong object store dù nhánh thử đã đóng. Dùng dữ liệu tổng hợp và chốt nơi thử trước.

## Cần Penn cho phép

- Cho phép sửa `.github/workflows/ci.yml` và `AGENTS.md` riêng theo luật repository.
- Cho phép tạo và dọn nhánh kiểm chứng có file thử vượt ngưỡng. Dọn nhánh là thao tác riêng.

## Câu hỏi cho Penn

1. Duyệt checkout đầy đủ ở job `check` và báo lỗi khi CI thiếu merge-base chứ? **Mặc định:** duyệt phương án này, giữ cảnh báo khi chạy local.
2. Chạy PR cố ý đỏ ở đâu? **Mặc định:** ưu tiên repo thử riêng nếu Penn cấp quyền. Với repo chính, chỉ tạo PR nháp sau khi Penn duyệt file thử và nơi thử.
