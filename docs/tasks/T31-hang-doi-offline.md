# T31 · Hàng đợi offline

| | |
|---|---|
| Giai đoạn | M7 · Hoàn thiện |
| Module | web/pwa |
| Phụ thuộc | T03, T22 |
| Nhãn | `pwa` |
| Màn hình mẫu | [`MCheckin`](../../design/screens/MCheckin.html) |
| Spec | PWA.md |

## Mục tiêu
Check-in khi mất mạng vẫn lưu và tự gửi khi có mạng.

## Phạm vi
- IndexedDB queue, `Idempotency-Key`, gửi khi `online` hoặc khi mở app
- Hiện trạng thái "chờ gửi"

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Test 4 trong `docs/PWA.md` xanh
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E offline

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

- 2026-12-18 · Plan do AI lập, Penn đồng ý làm T31 (cho tự duyệt plan).
- Đã làm:
  - Hàng đợi IndexedDB tự viết (`checkin-queue.ts`), không thêm thư viện. Khoá là `clientId` của check-in; server vốn đã bỏ qua bản trùng theo `(user, clientId)`.
  - Lưu khi không tới được máy chủ (fetch lỗi), báo "Đã lưu check-in trên máy, sẽ tự gửi khi có mạng". Màn Hôm nay hiện "N check-in chờ gửi".
  - Gửi lại khi mở app (đã đăng nhập), khi có sự kiện `online` và khi có mục mới; một lượt gửi tại một thời điểm, cũ trước. Kèm `Idempotency-Key` = `clientId`; server trả 400 nếu hai giá trị khác nhau.
  - Mỗi mục gắn `userId` của người tạo; chỉ gửi bằng phiên của đúng người đó, mục của người khác thì xoá không gửi. Mục chờ quá 7 ngày cũng xoá.
  - Kết quả gửi lại: 2xx xoá; 401/403 xoá cả hàng đợi; 429, 5xx, lỗi mạng giữ lại và dừng lượt; 4xx khác bỏ.
  - Gọi `navigator.storage.persist()` khi có mục mới (PWA.md).
- Quyết định của AI:
  - Đăng xuất hoặc hết phiên (401/403) thì xoá hàng đợi cùng dữ liệu offline, để người dùng sau trên máy không gửi nhầm. Đổi lại, check-in chờ gửi lúc hết phiên sẽ mất.
  - Chỉ check-in được offline khi màn check-in đã mở lúc có mạng: dữ liệu buổi chạy và giày (`GET /api/activities/:id/checkin`) không lưu cho offline. Mở màn từ đầu khi offline là việc khác, chưa làm.
- security-reviewer: ĐẠT, 1 Medium (mục không gắn người dùng) và 2 Low (403 làm kẹt hàng đợi; mục nằm trên máy vô hạn), đã sửa cả ba như trên.
- WebKit: khi offline request treo thay vì báo lỗi, nên app không gọi mạng khi `navigator.onLine` là false và đặt hạn 15 giây cho request lưu và gửi lại (quá hạn coi như mất mạng; gửi lại an toàn nhờ `clientId`).
