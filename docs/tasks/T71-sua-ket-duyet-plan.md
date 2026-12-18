# T71 · Giữ lượt lập plan và sửa mất nút lưu plan Crazy

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/app, web/lib/plan-attempt, web/features/plans |
| Phụ thuộc | T59, T68 |
| Nhãn | ui |
| Màn hình mẫu | — |
| Spec | §1.1 (hỏi lại đau và chấn thương mỗi lần lập plan) |

## Mục tiêu
Penn (2026-12-18):
- "đau hiện tại luôn yêu cầu, mặc dù tôi đã lưu nó." Mã lượt lập plan chỉ nằm trong bộ nhớ React, nên app tải lại (PWA bị iOS đóng) hoặc đi qua màn khác là sang lượt mới, và câu trả lời đau/chấn thương bị coi là cũ. Penn: "ok luật thì ok" (giữ luật hỏi lại mỗi lượt).
- "tôi không duyệt được plan": màn plan Crazy không có nút "Lưu bản nháp". Nút chỉ hiện khi đọc được ETag của bản xem trước; Cloudflare nén phản hồi thì đổi ETag thành dạng yếu `W/"…"`, client không nhận.

## Phạm vi
- Lượt lập plan lưu trong localStorage, kết thúc khi lưu plan (thường, Crazy, nhập), khi đăng xuất, hoặc sau 24 giờ.
- Client nhận ETag dạng yếu. Không đọc được mã phiên bản thì báo lỗi thay vì ẩn nút.

## Tiêu chí nghiệm thu
- [x] Lưu xác nhận đau rồi rời màn, tải lại app: vẫn "Đủ". Lượt kết thúc thì "Cần cập nhật" (e2e profile).
- [x] Xem trước Crazy trả ETag dạng yếu vẫn có nút "Lưu bản nháp" (e2e crazy-mode).
- [x] Unit test cho lượt: giữ, kết thúc, quá 24 giờ, dữ liệu hỏng.

## Ghi chú
- 2026-12-18: Penn duyệt mọi plan (quyền đứng); "ok luật thì ok".
- `e2e/pwa.spec.ts` "chừa vùng an toàn" đỏ ở máy cả trên `main`: do profile Chromium local, không liên quan.
