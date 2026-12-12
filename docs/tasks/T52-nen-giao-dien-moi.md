# T52 · Nền giao diện mới: màu sáng, tối và thư viện

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | ui, web |
| Phụ thuộc | T26 |
| Nhãn | ui |
| Màn hình mẫu | Figma U1, OAPPEAR (điện thoại), W8, W8D (web) |
| Spec | `docs/DESIGN.md` |

## Mục tiêu
Đổi nền thị giác của app sang bản Figma đã duyệt, có chế độ sáng, tối và theo hệ thống.

## Phạm vi
- `docs/DESIGN.md` và skill giao diện theo Figma.
- Token màu hai chế độ, cỡ chữ, bo góc trong `packages/ui`; bỏ nền lưới, tiêu đề in hoa và gạch chân trang trí.
- Chuyển class màu của các màn hiện có sang token theo vai trò, để mọi màn dùng được ở chế độ tối.
- Chọn Giao diện (Sáng, Tối, Theo hệ thống) trong Cài đặt; lưu trên thiết bị; không nháy màu khi mở app.
- Cài 4 thư viện đã duyệt, thêm `UiProvider`, mở quy tắc phụ thuộc cho `packages/ui`.

## Ngoài phạm vi
- Đổi hình dạng component và bố cục màn (T53–T57).
- Tiếng Anh.
- Engine, API, schema.

## Tiêu chí nghiệm thu
- [x] Mọi màn hiện có đọc được ở cả hai chế độ; axe sạch.
- [x] Lựa chọn giao diện giữ nguyên sau khi tải lại và khi offline; "Theo hệ thống" đổi theo máy.
- [x] CSP của bản build không đổi và không có lỗi vi phạm CSP.
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Unit: token khớp `DESIGN.md` §1 ở cả hai chế độ; tương phản của từng cặp chữ và nền; lưu và đọc lựa chọn giao diện.
- E2E hai profile: đổi giao diện, tải lại, theo hệ thống, axe ở chế độ tối.

## Ghi chú

### Penn duyệt lượt 1 ngày 2026-12-12
> duyệt, làm theo đề xuất, bắt đầu task 1. Những con số ngày, chỉ số ở figma chỉ tượng trưng. Nó là UI đã duyệt.

Áp dụng cho cả chuỗi T52–T57:
- Figma là giao diện đã duyệt. Ngày, chỉ số, pace trong Figma chỉ minh hoạ; số thật luôn lấy từ engine và API.
- Giữ nguyên engine, API, schema. Ẩn các phần Figma có mà app chưa có: tự nhập giờ mục tiêu, plan xếp hàng, mẫu plan, chỉnh pace từng bước, áp dụng cho mọi bài cùng loại, giờ tập, loại gym, lý do bỏ qua, xoá bài. Muốn làm thì mở task riêng.
- Tiếng Anh làm sau cùng, trong task riêng. Chưa cài i18next.
- Màn web chưa vẽ thì dàn theo khung web đã có (thanh bên 248 px, lưới 720 + 368).
- Được cài `@base-ui/react`, `react-day-picker`, `motion`, `@ncdai/react-wheel-picker`. Không cài `date-fns` riêng.
- Được sửa `docs/DESIGN.md` và skill `athletic-telemetry-ui`.
- Penn dặn thêm cùng ngày: chia việc cho Codex. Claude viết task, luật thiết kế, cài thư viện và review; Codex code và test.

### Quyết định kỹ thuật
- CSP giữ nguyên, không thêm `unsafe-inline`. Base UI bọc trong `CSPProvider disableStyleElements`; motion không dùng `AnimatePresence mode="popLayout"` hay `AnimateView`, vì cả hai chèn thẻ `<style>`.
- `motion` ghim 15.0.1 (phát hành 2026-12-04) để qua được mốc 7 ngày khi `minimumReleaseAge` nâng lên.
- Màu khai báo bằng `light-dark()` cùng `color-scheme`, nên "Theo hệ thống" không cần JS.
- Figma không có giá trị tối cho `input-border`, `cobalt-hover` và dải `data-*`; Claude chọn, có test tương phản.
- Hai thẻ `theme-color` trong HTML giữ màu canvas cho chế độ hệ thống qua `data-system-color`. Script đồng bộ `/theme-init.js` áp dụng trước CSS. Khi đổi trong app hoặc nhận sự kiện `storage`, `theme.ts` cập nhật thuộc tính trên `<html>` và hai thẻ meta. Lựa chọn thuộc về trình duyệt nên đăng xuất vẫn giữ.
- Bản build dùng biến do Lightning CSS sinh từ `light-dark()`. Bài E2E preview kiểm màu tính được khi theo hệ thống, ép sáng và ép tối trên cả hai profile.
- Plugin service worker đã precache tất cả chunk, gồm chunk tính năng Motion nạp động. Thêm `/theme-init.js` vào precache của file public. Bài offline kiểm cả hai đường dẫn trong cache.
- Các bài axe và đổi giao diện giữa hai tab chạy trên máy chủ dev, nơi helper phiên của WebKit còn bắt được request API qua Playwright. Bài CSP và lưu lựa chọn offline chạy trên preview với service worker thật.
- Icon và viền focus trên nền lime dùng `ink` ở lịch tập. Cặp `cobalt` trên `lime` trong chế độ tối đạt 2,70:1, dưới ngưỡng 3:1 cho icon; giữ nguyên bảng màu và đổi vai trò của icon.
- Review của Claude (2026-12-12): chạy cả bộ E2E với máy ép chế độ tối bằng config tạm, không commit. Lượt đầu 241 đạt, 7 lỗi trên iPhone kèm lỗi mất file trace trong `test-results`; chạy lại riêng 3 file có lỗi thì 53 đạt, 0 lỗi, 3 skip. Bộ test cố định chỉ chạy axe chế độ tối trên 4 màn; T53–T57 thêm axe chế độ tối cho màn mình làm.
- `security-reviewer` (2026-12-12): ĐẠT, một phát hiện Low. `@ncdai/react-wheel-picker` chỉ có một maintainer nên ghim đúng `1.2.3`; đọc diff của gói trước khi nâng bản.

### Penn duyệt lượt 2 ngày 2026-12-12
> Tôi phải treo máy. Bạn làm tiếp nhé. duyệt và approve các đề xuất của bạn. Chia sẻ việc cho codex nhé.

Làm tiếp chuỗi T53–T57 theo plan đã duyệt. Việc ngoài plan đó (thư viện khác, schema, secret, harness, spec) vẫn phải hỏi riêng.
