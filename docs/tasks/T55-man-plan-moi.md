# T55 · Màn Plan: danh sách, chi tiết, kiểm tra, nhập, sửa bài

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/plans |
| Phụ thuộc | T53 |
| Nhãn | ui |
| Màn hình mẫu | Figma P1, P2, P3, P5, T2, T3, OSTEP, ONAME, W2, W3, W4 |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Các màn Plan hiện có theo giao diện mới.

## Phạm vi
- Danh sách plan, chi tiết plan, kiểm tra plan, nhập plan, sửa bài và sửa bước.

## Ngoài phạm vi
- Đổi engine, API, schema.
- Phần Figma có mà app chưa có: ẩn khỏi màn, xem Ghi chú của T52.

## Tiêu chí nghiệm thu
- [ ] Giữ đủ hành vi và cảnh báo hiện có.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E `plans.spec.ts`, `plan-check.spec.ts` ở hai profile.

## Ghi chú
Penn duyệt cả chuỗi T52–T57 ngày 2026-12-12; phạm vi và quyết định chung ghi ở Ghi chú của T52.

### Quyết định kỹ thuật

- Danh sách Plan và thẻ ở thanh bên dùng chung trang đầu của API danh sách. Thanh bên chỉ tải trên web, làm mới sau kích hoạt và huỷ yêu cầu còn chờ khi đăng xuất. API danh sách có tổng số tuần và ngày race. Ngày hôm nay có ở API chi tiết, nên tuần hiện tại và ngày còn lại chỉ hiện ở chi tiết.
- Biểu đồ tuần dùng số km API trả. Biểu đồ bài tập và màn sửa bước giữ số liệu từ bài và kết quả xem trước. API chi tiết không có tổng thời gian theo tuần để hiện bộ chọn thời gian trong W4.
- Dùng lại Sheet cho bài tập và sửa bước, ConfirmDialog cho thay plan đang áp dụng, và cùng một bảng kiểm tra cho plan mới, plan đã lưu và JSON. Tuỳ chọn sửa, xác nhận lại dữ liệu và điều kiện lưu lấy từ luồng hiện có. Giới hạn file lấy từ hợp đồng nhập JSON.
- Giữ dán JSON, prompt và schema dưới khối nhập file. Bố cục editor phản ánh các trường app hỗ trợ, gồm nhập trực tiếp số nguyên cùng bộ tăng giảm và pace chỉ đọc.
- Soát bảo mật đạt. Gitleaks, Semgrep và kiểm OSV trên lockfile không có phát hiện mới.
- Đối chiếu 36 ảnh sáng và tối trên WebKit 430 × 932 và Chromium 1440 × 900, dùng plan sinh từ engine. Giới hạn hiển thị tên plan dài trong thanh quay lại, chỉnh lề desktop về 40 px và thêm viền tương phản cho cột tuần sắp tới.
- Các ca E2E liên quan đạt trên hai profile qua hai lượt. Lượt chạy lại xác nhận thanh hành động Crazy mode vừa 375 px và sheet tạo plan đủ tương phản sau khi mở xong. Ca passkey dành riêng cho Chromium vẫn được bỏ qua trên WebKit.
- `pnpm check` đạt với 1.511 bài kiểm tra và 13 golden. Tổng JS gzip trong `dist/client/assets` tăng từ 244.645 lên 266.975 byte. Chunk khởi động tăng từ 197.112 lên 219.439 byte. Đo hai bản production bằng `node:zlib`.

### Sửa sau review ngày 2026-12-13

- Khoá hai nút Huỷ khi lưu bài và kiểm vòng đời trước khi điều hướng. Danh sách tải lại khi `/me` xác nhận cùng người dùng, loại phản hồi cũ khi đổi phiên, đăng xuất hoặc kích hoạt.
- Đưa trạng thái lên đầu chi tiết. Gom nhãn nguồn theo khối, gộp thanh giai đoạn theo số ngày, đưa Pace lên cột phải web và giữ lưới hai cột. Ngày buổi tập dùng dạng ngắn với thứ đầy đủ cho trình đọc màn hình.
- Dùng phút:giây cho thời lượng bài, mét cho bước dưới 1 km và một ô nhập kèm nút −/+ trong sheet. Đổi nút xác nhận thành “Thay plan”.
- Ba spec `plans`, `plan-check` và `crazy-mode` đạt với hai worker, gồm ca giữ PATCH để kiểm khoá cả hai nút Huỷ. Lượt cuối có 42 ca đạt, tính cả hai ca thiết lập phụ thuộc và hai ca chụp ảnh tạm. Đã mở 26 ảnh sáng/tối ở WebKit 430 × 932 và Chromium 1440 × 900. Soát bảo mật, Semgrep trên diff và OSV trên lockfile đạt.
- `VITEST_MAX_WORKERS=2 pnpm check` đạt với 1.514 ca đạt, một ca được bỏ qua theo cấu hình có sẵn, và 13 golden đạt.
