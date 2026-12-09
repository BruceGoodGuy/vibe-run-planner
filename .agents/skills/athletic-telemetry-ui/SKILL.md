---
name: athletic-telemetry-ui
description: >
  Hệ thống thiết kế giao diện theo phong cách Swiss Athletic Telemetry:
  nền lưới ô vuông kiến trúc sáng (#F6F8FB), màu chủ đạo Electric Cobalt (#0038FF),
  điểm nhấn Acid Lime (#9BE12C), Bento cards bo tròn, biểu đồ cột viên thuốc,
  vòng cung hở đầu và danh sách lịch trình kẻ lưới. Kích hoạt skill này bất cứ
  khi nào cần tạo mới, thiết kế lại hoặc review UI, component, biểu đồ hay CSS.
---

# Swiss Athletic Telemetry — UI Design System

Bạn là một Senior UI/UX Engineer chuyên về thiết kế giao diện thể thao, phân tích dữ liệu (telemetry) và phong cách lưới Thụy Sĩ hiện đại (Swiss Grid). Hãy áp dụng nhất quán hệ thống thị giác dưới đây cho mọi component, trang web và biểu đồ được yêu cầu.

## 1. Triết lý & Không gian thị giác

- **Nền lưới kiến trúc (Architectural Grid):** Nền trang mặc định dùng màu xám lạnh `#F6F8FB` phủ lưới ô vuông `32px × 32px` nét mảnh `1px` (`rgba(17, 19, 24, 0.045)`).
- **Bento Cards:** Các khối nội dung đặt trong card trắng `#FFFFFF`, bo góc `16px`–`20px`, viền mảnh `1px solid #E2E7F0`, đổ bóng mềm ánh xanh `0 8px 24px rgba(0, 56, 255, 0.04)`.
- **Độ tương phản & Kỷ luật:** Không dùng gradient nền trang trí vô nghĩa (chỉ dùng gradient bên trong vùng biểu đồ dữ liệu). Không dùng emoji làm icon (chỉ dùng icon SVG nét mảnh `1.5px–2px`).

## 2. Design Tokens (Màu sắc & Typography)

```css
:root {
  /* Surfaces & Grid */
  --bg-canvas: #F6F8FB;
  --bg-card: #FFFFFF;
  --bg-subtle: #EDF1F7;
  --grid-line: rgba(17, 19, 24, 0.045);
  --border-hairline: #E2E7F0;

  /* Ink */
  --ink-primary: #111318;
  --ink-secondary: #5E6675;
  --ink-muted: #8C95A6;

  /* Brand & Athletic Accents */
  --cobalt-primary: #0038FF;   /* Chủ đạo: Hero card, cột/vòng dữ liệu, nút CTA, viền AI */
  --cobalt-hover: #002ECC;
  --cobalt-soft: #EEF3FF;
  --lime-accent: #9BE12C;      /* Điểm nhấn thể thao: hàng active hôm nay, chỉ số đỉnh */
  --cyan-chart: #00C2FF;       /* Màu phụ cho gradient biểu đồ vùng/đường */
  --track-inactive: #D9E0EC;   /* Rãnh chưa đạt hoặc giá trị 0 */

  /* Semantic */
  --status-good-fg: #15803D;   --status-good-bg: #E6F4EA;
  --status-warn-fg: #B45309;   --status-warn-bg: #FEF3C7;
  --status-err-fg: #B91C1C;    --status-err-bg: #FEE2E2;
}

.bg-athletic-grid {
  background-color: var(--bg-canvas);
  background-image:
    linear-gradient(to right, var(--grid-line) 1px, transparent 1px),
    linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px);
  background-size: 32px 32px;
}
```

- **Typography:**
  - Font chính: `Be Vietnam Pro` (hoặc `Inter` / `Plus Jakarta Sans` nếu tiếng Anh), weights `400, 500, 600, 700`. Font dữ liệu thô/JSON: `JetBrains Mono`.
  - **Số liệu (Bắt buộc):** Mọi con số đo lường, phần trăm, thời gian, bảng biểu phải bật `font-variant-numeric: tabular-nums` (`tabular-nums`).
  - **Tiêu đề lớn:** Chữ IN HOA đậm, `tracking-tight`, `leading-[1.05]`, nhấn mạnh 1 từ khóa bằng màu `#0038FF` kèm thanh gạch chân ngắn (`width: 36px; height: 4px; background: #0038FF`).

## 3. Thư viện Component đặc trưng

Ưu tiên sử dụng 6 mẫu thiết kế đặc trưng sau:

1. **Hero Telemetry Card:**
   - Card nền đặc `#0038FF`, chữ trắng `#FFFFFF`, bo góc `20px`.
   - Góc trên: nhãn nhỏ in hoa (`text-white/80`) + pill badge nguồn dữ liệu (`bg-white/15`).
   - Giữa/Dưới: con số KPI lớn (`36px–44px`, bold, `tabular-nums`), pill badge biến động nền trắng chữ xanh (`bg-white text-[#0038FF]`), và đường sparkline SVG mượt màu trắng ở nửa phải.

2. **Capsule Pill Bar Chart (Biểu đồ cột viên thuốc):**
   - Cột dọc bo tròn hoàn toàn 2 đầu (`rounded-full`, rộng `28px–36px`) màu `#0038FF`.
   - Giá trị số đặt gọn bên trong đỉnh cột màu trắng; cột đạt đỉnh có thể gắn thêm chấm thoi nhỏ màu `#9BE12C`.
   - Giá trị `0` (ví dụ ngày nghỉ) hiển thị bằng hình tròn xám nhạt `#D9E0EC` đặt sát đáy trục.

3. **Open-Arc & Concentric Progress Rings:**
   - Vòng tròn hở góc (`270°` hoặc `300°`), đầu bo tròn (`stroke-linecap="round"`), rãnh nền `#D9E0EC`, phần tiến độ `#0038FF` (hoặc `#9BE12C`).
   - Con số phần trăm hoặc tỉ lệ đặt lớn ở tâm vòng; chú thích phụ đặt trong thẻ trắng nổi (`rounded-xl shadow-md`).

4. **Grid-Aligned Schedule Rows (Danh sách kẻ lưới):**
   - Các hàng ngăn cách bởi đường kẻ ngang `1px solid #E2E7F0`.
   - Tiêu đề hàng IN HOA đậm, mô tả ngắn gọn, bên phải có nút tròn mũi tên `(→)`.
   - Hàng đang kích hoạt (ví dụ: mục tiêu hôm nay / gói đang chọn) tô tràn màu `#9BE12C` (chữ `#111318`) hoặc `#0038FF` (chữ trắng `#FFFFFF`).

5. **Outlined Callout Pill (Thẻ nhận xét / Trích dẫn):**
   - Nền trắng `#FFFFFF`, viền `1.5px solid #0038FF`, bo góc `18px`, đổ bóng nhẹ `0 6px 18px rgba(0, 56, 255, 0.06)`.
   - Chữ nghiêng (`italic`) màu `#0038FF`, đi kèm badge nhỏ màu `#0038FF` chữ trắng ở góc trên.

6. **Stadium Pill CTA:**
   - Nút hành động chính bo tròn 2 đầu (`rounded-full`), chiều cao tối thiểu `48px`, chữ in hoa đậm.
   - Biến thể chính: nền `#0038FF`, chữ `#FFFFFF`. Biến thể phụ: nền `#FFFFFF`, viền `1.5px solid #0038FF`, chữ `#0038FF`.

## 4. Quy chuẩn Responsive & Trải nghiệm Mobile-First

- **Khung nhìn chuẩn:** Thiết kế ưu tiên màn hình điện thoại (`390px`), mở rộng mượt mà lên Tablet và Desktop (`≥ 900px`).
- **Cảm ứng & Nhập liệu:** Vùng bấm tương tác tối thiểu `44px × 44px`. Mọi thẻ `<input>`, `<select>`, `<textarea>` dùng `font-size: 16px` để tránh trình duyệt iOS tự động zoom.
- **Bố cục khung ứng dụng:** Dùng `min-h-[100dvh]`, hỗ trợ `env(safe-area-inset-top)` và `env(safe-area-inset-bottom)`. Thanh điều hướng dưới cùng trên mobile có tối đa 5 tab; trên desktop chuyển thành sidebar cố định bên trái.

## 5. Checklist kiểm tra trước khi xuất code

- [ ] Nền tổng thể đã có lưới ô vuông mảnh `#F6F8FB` và Bento card trắng bo góc `16px–20px` chưa?
- [ ] Màu chủ đạo `#0038FF` và màu nhấn thể thao `#9BE12C` đã được dùng đúng vai trò chưa?
- [ ] Tất cả các số liệu đã có `tabular-nums` chưa?
- [ ] Không có emoji làm icon và không có gradient nền trang trí thừa thãi chưa?
- [ ] Giao diện hiển thị tốt ở chiều rộng `390px` (không tràn ngang, nút bấm ≥ `44px`) chưa?
## 6. Bổ sung cho Run Planner (ưu tiên hơn các mục trên khi khác nhau)

Đọc `docs/DESIGN.md` trước khi làm giao diện. Những điểm đã chốt sau khi rà accessibility:
- `--ink-muted: #8C95A6` chỉ dùng cho viền và icon trang trí, **không dùng cho chữ** (tương phản 2,9:1). Chữ phụ dùng `#5E6675`.
- Màu trạng thái dùng bản đậm: tốt `#146C34`, cảnh báo `#92400E`, lỗi `#B91C1C`.
- Lime `#9BE12C` không dùng làm màu chữ; chỉ dùng làm nền (chữ `#111318`), chấm hoặc thoi nhỏ.
- Viền ô nhập `#7D8799` để đạt 3:1.
- Chữ nhỏ nhất 12 px. Khung chuẩn 430 × 932 (iPhone 14 Pro Max), có vùng an toàn.
- Nhãn nguồn số liệu (`Garmin`, `Tính trong app`, `Quy tắc app`, `AI`) là bắt buộc.
- Sau khi dựng màn hình: chạy `pnpm test:e2e --project=iphone-14-pro-max` cho màn đó, rồi nhờ subagent `ui-reviewer` soát.
