# T68 · Sửa kẹt ở Dữ liệu lập plan và trang bị thu nhỏ trên iPhone

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/profile, web/features/insights |
| Phụ thuộc | T59, T64, T66 |
| Nhãn | ui |
| Màn hình mẫu | — |
| Spec | §1.3 (chỉ hiển thị, không đổi công thức) |

## Mục tiêu
Penn (2026-12-18), kèm ảnh chụp: "Vẫn bị kẹt ở lập plan" và "Màn hình này đang lỗi. Tắt thu phóng để giống app" (màn Chỉ số bị thu nhỏ còn khoảng 40% bề ngang).

## Phạm vi
- Nút cuối màn Dữ liệu lập plan khi còn thiếu: ghi tên mục (`Bổ sung: Đau hiện tại`), bấm thì mở form của mục đó hoặc cuộn tới và đặt focus. Trước đây nút bị khoá và mục "Đau hiện tại" nằm trên đầu trang nên dễ bỏ sót.
- Chế độ Cơ bản: mục Mốc thành tích nói rõ vì sao kết quả tự khai chưa được dùng (quá 6 tuần, hoặc chưa chạy hết sức trên đường phẳng). Form chỉ cho chọn ngày trong 6 tuần, mặc định hôm nay.
- Đi từ Crazy mode mà chọn Cơ bản: báo Crazy cần chế độ Nâng cao.
- Nhiệt độ lúc xuất phát hiện "Không bắt buộc" thay vì "Thiếu" (không chặn lập plan, chưa có nguồn dự báo).
- Màn Chỉ số và Hôm nay: bảng ẩn cho trình đọc màn hình (`table.sr-only`) không co về 1 px nên kéo trang rộng 859 px, iOS thu nhỏ cả trang. Bọc bảng trong `div.sr-only`. Thêm `overflow-x: clip` cho `body`, `touch-action: manipulation` cho `html` (bỏ phóng to khi chạm đúp).

## Ngoài phạm vi
- Khoá hẳn pinch-zoom (`user-scalable=no`): axe báo lỗi nghiêm trọng (WCAG 1.4.4) và luật 6 của dự án ưu tiên accessibility. Chờ Penn quyết.

## Tiêu chí nghiệm thu
- [x] Nút còn thiếu ghi tên mục và đưa tới mục đó (e2e profile).
- [x] Kết quả tự khai quá 6 tuần có lời giải thích; ô ngày có `min` (e2e profile).
- [x] Màn Chỉ số có đủ dữ liệu không rộng hơn màn hình (e2e insights).
- [x] `pnpm check` xanh, e2e liên quan xanh ở máy.
- [ ] Qua `security-reviewer`.

## Ghi chú
- Plan được duyệt theo lệnh thường trực của Penn ("duyệt mọi plan", "tiếp tục làm cho xong dự án"); lỗi Penn báo nên làm trước T67.
- AI chọn: không dùng `user-scalable=no` vì axe chặn và luật 6. Cách sửa gốc là bỏ phần tử tràn ngang, nên trang không còn bị thu nhỏ khi mở.
