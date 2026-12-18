# T69 · Lưu file FIT gốc vào R2

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | sync, worker/lib/env, wrangler |
| Phụ thuộc | T62, T67 |
| Nhãn | security |
| Màn hình mẫu | — |
| Spec | §11.2 (file gốc cho phân tích sau buổi chạy) |

## Mục tiêu
Penn (2026-12-18): "đã tạo Bucket R2: fit-storage". Giữ file FIT gốc thay vì bỏ sau khi đọc, để sau này phân tích lại (vùng tim, lap) và dựng lại đường chạy.

## Phạm vi
- Binding `FIT_BUCKET` → bucket `fit-storage` trong `wrangler.jsonc`. Env `test` dùng bucket giả lập local `fit-storage-test`.
- `r2BlobStore`: ghi file với `onlyIf: etagDoesNotMatch '*'` để không ghi đè.
- Đồng bộ dùng R2 khi có binding, không có thì giữ hành vi cũ (bỏ file).

## Ngoài phạm vi
- Route tải file FIT ra ngoài (không làm: file có toàn bộ GPS).
- Tải lại FIT cho buổi cũ (đã đánh dấu có khoá FIT nên đồng bộ không tải lại); làm ở task sau nếu Penn cần.

## Tiêu chí nghiệm thu
- [x] Ghi file mới, không ghi đè file đã có (test với R2 giả lập).
- [x] `pnpm check` xanh.
- [x] Qua `security-reviewer`.

## Ghi chú
- 2026-12-18: Penn tạo bucket `fit-storage` và duyệt thêm binding R2 `FIT_BUCKET` ("OK").
- `worker-configuration.d.ts`: thêm tay `FIT_BUCKET: R2Bucket`, vì chạy `wrangler types` ở máy sinh ra file khác bản đang dùng.
- security-reviewer: ĐẠT. Ý Low để sau: file FIT giữ vô thời hạn (chưa có đường xoá theo tài khoản); thiếu binding thì im lặng bỏ file; R2 lỗi thì lượt đồng bộ đó hỏng và lượt sau thử lại. Penn giữ bucket `fit-storage` ở chế độ private (không bật r2.dev hay custom domain).
