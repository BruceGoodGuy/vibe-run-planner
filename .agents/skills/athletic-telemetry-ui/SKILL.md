---
name: athletic-telemetry-ui
description: >
  Hệ thống thiết kế giao diện của Run Planner theo bản Figma đã duyệt (kiểu app iOS,
  có chế độ sáng và tối): nền xám phẳng, thẻ bo góc, nhóm danh sách, sheet, màu chính
  Electric Cobalt, điểm nhấn Lime, màu theo loại bài. Kích hoạt skill này bất cứ khi nào
  cần tạo mới, thiết kế lại hoặc review UI, component, biểu đồ hay CSS.
---

# Giao diện Run Planner

`docs/DESIGN.md` là nguồn luật: bảng màu, cỡ chữ, bo góc, vùng an toàn. Đọc file đó trước. Skill này nói cách áp dụng.

## 1. Trước khi dựng màn

1. Xem màn Figma ghi trong task (file `4Vku5dkp83b1a2sEwI2IEy`, điện thoại `23:250`, web `72:250`). Không có quyền Figma thì báo, không tự đoán bố cục.
2. Ngày và chỉ số trong Figma chỉ minh hoạ. Lấy số từ API và engine.
3. Phần Figma có mà API chưa có thì ẩn, theo Ghi chú của T52.

## 2. Màu

- Chỉ dùng class token theo vai trò: `bg-canvas`, `bg-card`, `bg-track`, `bg-subtle`, `text-ink`, `text-ink-2`, `border-hairline`, `bg-cobalt text-on-tint`, `bg-hero text-on-hero`.
- Không viết hex, `white`, `black`, hay biến thể `dark:`. Token tự đổi theo chế độ.
- Nền `cobalt` ở chế độ tối là màu nhạt, nên chữ trên đó luôn là `text-on-tint`, không phải trắng.
- Loại bài: `easy`, `quality`, `long`, `gym`, `rest`, dùng làm vạch, cột, nhãn; luôn có chữ đi kèm.
- `lime` chỉ cho hôm nay và tiến độ. Màn đăng nhập dùng nhóm `stage`. Chữ trên `lime` là `text-lime-ink` hoặc `text-ink`.

## 3. Bố cục

- **Điện thoại:** tiêu đề lớn hoặc thanh trên có nút quay lại, nội dung cuộn, nút chính dính đáy, tab bar 5 mục. Việc phụ mở trong sheet từ dưới lên.
- **Web (từ 900 px):** thanh bên 248 px thay tab bar, nội dung hai cột. Việc phụ mở trong drawer bên phải hoặc popover.
- Một code cho cả hai: cùng component, đổi bố cục bằng CSS. Không tạo hai bản màn.

## 4. Thư viện (chỉ import trong `packages/ui`)

| Việc | Dùng |
|---|---|
| Sheet, drawer, hộp xác nhận, popover, select, toast, công tắc, bộ tăng giảm | `@base-ui/react` |
| Lịch | `react-day-picker`, locale `vi`, tuần bắt đầu thứ Hai |
| Bánh xe giờ | Cột cuộn tự viết trong `packages/ui` (CSS scroll-snap), kèm ô nhập cho trình đọc màn hình |
| Chuyển động | `motion/react-m` trong `UiProvider` (LazyMotion) |
| Biểu đồ | SVG tự vẽ |

CSP cấm thẻ `<style>`: không dùng `AnimatePresence mode="popLayout"`, `AnimateView`, và không gỡ `CSPProvider`.

## 5. Kiểm tra trước khi xong

- [ ] Đúng màn Figma ở 430 × 932 và web; dùng được ở 375 px.
- [ ] Đọc được ở cả sáng và tối; axe sạch ở hai chế độ.
- [ ] Vùng bấm từ 44 px, chữ từ 12 px, ô nhập từ 16 px, số `tabular-nums`.
- [ ] Trạng thái có chữ; số liệu có nhãn nguồn; nhãn `AI` không gắn cho con số.
- [ ] Có trạng thái đang tải, trống, lỗi, mất mạng.
- [ ] Chạy `pnpm test:e2e --project=iphone-14-pro-max` cho màn đó, rồi nhờ `ui-reviewer` soát.
