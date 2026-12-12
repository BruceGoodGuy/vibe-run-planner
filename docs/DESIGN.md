# Thiết kế

Giao diện kiểu app iOS, Penn duyệt trên Figma ngày 2026-12-12 (T52). Cách áp dụng nằm trong skill `.claude/skills/athletic-telemetry-ui/SKILL.md`. File này ghi bảng màu và các quy tắc cứng.

**Nguồn sự thật cho bố cục:** file Figma `4Vku5dkp83b1a2sEwI2IEy`, trang điện thoại `23:250`, trang web `72:250`. Ngày và chỉ số trong Figma chỉ minh hoạ; số thật lấy từ engine và API. Màn chưa có trong Figma thì lấy nội dung từ `design/screens/`, còn hình thức theo file này.

## 1. Bảng màu theo vai trò (không thêm màu ngoài bảng này)

Mỗi token có hai giá trị, khai báo một chỗ bằng `light-dark()` trong `packages/ui/src/styles/tokens.css`.

| Token | Vai trò | Sáng | Tối |
|---|---|---|---|
| `canvas` | Nền trang | `#F2F3F7` | `#0B0D12` |
| `card` | Thẻ, sheet, thanh tab | `#FFFFFF` | `#171A21` |
| `track` | Nút phụ, ô nhập, rãnh, nhãn trung tính | `#E8EAEF` | `#262A34` |
| `subtle` | Ô lồng trong thẻ | `#F6F7F9` | `#1D2028` |
| `hairline` | Đường kẻ | `#D5D9E0` | `#323743` |
| `ink` | Chữ chính | `#111318` | `#F2F4F8` |
| `ink-2` | Chữ phụ | `#545B68` | `#A8AFBD` |
| `input-border` | Viền ô nhập (đạt 3:1) | `#7D8799` | `#7D8799` |
| `cobalt` | Màu chính: nút chính, link, đang chọn | `#0038FF` | `#8FA6FF` |
| `cobalt-hover` | Màu chính khi rê chuột | `#002ECC` | `#A9BAFF` |
| `on-tint` | Chữ và icon trên nền `cobalt`, `quality`, `err` | `#FFFFFF` | `#0B0D12` |
| `hero` | Nền thẻ nhấn mạnh | `#111318` | `#E9ECF3` |
| `on-hero` | Chữ trên `hero` | `#FFFFFF` | `#0B0D12` |
| `on-hero-2` | Chữ phụ trên `hero` | `#B9BFCA` | `#4B5363` |
| `stage` | Nền màn đăng nhập, luôn tối ở cả hai chế độ | `#111318` | `#0B0D12` |
| `on-stage` | Chữ trên `stage` | `#FFFFFF` | `#F2F4F8` |
| `on-stage-2` | Chữ phụ trên `stage` | `#B9BFCA` | `#A8AFBD` |
| `stage-accent` | Nút và icon trên `stage` | `#9BE12C` | `#9BE12C` |
| `on-stage-accent` | Chữ trên `stage-accent` | `#2B4A00` | `#2B4A00` |
| `lime` | Nhấn: hôm nay, tiến độ | `#9BE12C` | `#446B0A` |
| `lime-soft` | Nền nhãn nhấn | `#EEF8DE` | `#1F2B0C` |
| `lime-ink` | Chữ trên `lime` và `lime-soft` | `#2B4A00` | `#D3F29E` |
| `good` | Tốt | `#0F7A42` | `#5FD394` |
| `good-bg` | Nền tốt | `#E2F5E9` | `#10301F` |
| `warn` | Cảnh báo | `#8F4600` | `#FFB561` |
| `warn-bg` | Nền cảnh báo | `#FFF0DB` | `#36250B` |
| `err` | Lỗi | `#C0261A` | `#FF8A7F` |
| `err-bg` | Nền lỗi | `#FDE7E5` | `#3B1614` |
| `easy` | Bài nhẹ | `#0F7A42` | `#5FD394` |
| `quality` | Bài nhanh | `#C2410C` | `#FF9B66` |
| `long` | Chạy dài | `#0038FF` | `#8FA6FF` |
| `gym` | Gym | `#6D4AE8` | `#B7A2FF` |
| `rest` | Ngày nghỉ | `#C9CED7` | `#4A5160` |
| `data-50` | Nền nhạt của màu chính, dải dữ liệu bậc 1 | `#E8EEFF` | `#1C2550` |
| `data-200` | Dải dữ liệu bậc 2 | `#A9BFFF` | `#33437F` |
| `data-400` | Dải dữ liệu bậc 3 | `#2E5BFF` | `#5F78D8` |
| `data-500` | Dải dữ liệu bậc 4 | `#0038FF` | `#8FA6FF` |
| `data-700` | Dải dữ liệu bậc 5 | `#0026B3` | `#C3CEFF` |

Trạng thái và loại bài luôn đi kèm chữ hoặc biểu tượng, không chỉ dựa vào màu.

## 2. Quy tắc cứng

- **Chế độ:** Sáng, Tối, Theo hệ thống (mặc định). Không viết màu riêng cho một chế độ ngoài `tokens.css`.
- **Tương phản ở cả hai chế độ:** chữ đạt 4,5:1, chữ lớn (từ 24 px, hoặc từ 18,66 px đậm) đạt 3:1. Viền ô nhập và icon mang nghĩa đạt 3:1.
- **Chữ:** Be Vietnam Pro, nhỏ nhất 12 px. Ô nhập từ 16 px để iOS không tự phóng to. Tiêu đề viết thường, không in hoa, không gạch chân trang trí. Số luôn `tabular-nums`.
- **Cỡ chữ** (px, cỡ/dòng):

| Kiểu | Cỡ | Đậm |
|---|---|---|
| Tiêu đề lớn | 32/40 | 700 |
| Tiêu đề 1 | 26/32 | 700 |
| Tiêu đề 2 | 22/28 | 600 |
| Tiêu đề 3 | 19/24 | 600 |
| Đầu mục | 17/22 | 600 |
| Thân | 17/24 | 400 |
| Callout | 16/22 | 400, 500 |
| Phụ | 15/20 | 400, 500 |
| Ghi chú | 13/18 | 400, 600 |
| Nhãn | 12/16 | 500 |
| Số | 48/52, 34/40, 22/28 | 700 |

- **Bo góc:** thẻ 18 px (web 20 px), nhóm danh sách 16 px, nút 14 px (web 12 px), ô và bước 12–14 px, sheet 22 px, chip và nút tròn bo hết.
- **Nền trang phẳng:** không lưới, không đổ bóng thẻ. Popover được dùng bóng. Thanh trên, thanh dưới và tab bar mờ nền.
- **Vùng bấm:** tối thiểu 44 × 44 px. Nút chính cao 50 px. Link nằm trong đoạn văn được miễn.
- **Nút:** mỗi màn hình chỉ có một nút chính. Nút phụ nền `track` hoặc `data-50`.
- **Focus:** viền `3px` màu `cobalt`, cách `2px`. Trên nền `cobalt` thì viền `on-tint`.
- **Kích thước màn hình:** khung chuẩn 430 × 932 (iPhone 14 Pro Max); vẫn phải dùng được ở 375 px. Web 1440 × 900: thanh bên 248 px, nội dung lưới 720 + 368.
- **Chuyển động:** tắt khi máy bật giảm chuyển động. Nội dung phải hiểu được khi không có chuyển động.
- **Vùng an toàn:**
  - thanh tab: `padding-bottom: max(22px, env(safe-area-inset-bottom))`;
  - thanh "Quay lại" dính đầu: `padding-top: max(8px, env(safe-area-inset-top))`;
  - **chỉ chừa vùng an toàn một lần**: màn có thanh dính đầu thì nội dung bên dưới không cộng thêm.
- **Nhãn nguồn số liệu**, bắt buộc bên cạnh mỗi số liệu:
  - `Garmin`: số đo từ đồng hồ;
  - `Tính trong app` hoặc `Công thức trong app`: số do code tính;
  - `Quy tắc app`: ngưỡng app tự đặt, không có nghiên cứu trực tiếp;
  - `AI`: nội dung do AI viết, **chỉ** dùng cho nhận xét, không dùng cho con số, kể cả khi Figma gắn nhãn AI cạnh số.
- **Không có trong giao diện:** emoji làm icon, gradient trang trí, "xác suất đạt", "điểm tổng" của buổi chạy.

## 3. Màn hình và artboard cũ

Bảng này trỏ tới bản thiết kế trước T52, chỉ dùng để tra nội dung. Màn Figma tương ứng ghi trong từng task.

| Màn hình | File mẫu (`design/screens/<Tên>.html` + `png/<Tên>.png`) | Task |
|---|---|---|
| Đăng nhập passkey | `MLogin` | T06 |
| Mã khôi phục | `MRecovery` | T07 |
| Thiết lập lần đầu | `MOnboarding` | T11 |
| Hôm nay | `MToday` | T25 |
| Plan (theo tuần) | `MPlan` | T26 |
| Tất cả plan | `MPlans` | T26 |
| Tạo plan mới | `MPlanWizard` | T26 |
| Import plan | `MPlanImport` | T26 |
| Crazy mode: nhập race, test, mục tiêu, plan | `MCrazySetup`, `MCrazyTest`, `MCrazyGoal`, `MCrazyPlan` | T15 |
| Dữ liệu lập plan | `MPlanData` | T11 |
| Kiểm tra plan | `MPlanCheck` | T16 |
| Đánh giá sau buổi chạy | `MWorkout` | T24 |
| Cảm nhận sau buổi chạy | `MCheckin` | T22 |
| Sửa bài tập | `MWorkoutEdit` | T26 |
| Đổi lịch tuần | `MReschedule` | T19 |
| Chỉ số | `MInsights` | T27 |
| Đề xuất (hộp thư) / chi tiết đề xuất | `MAiReview`, `MProposal` | T28 |
| Đánh giá plan | `MReview` | T27 |
| Bảo mật và kết nối | `MSecurity` | T29 |
| Bản desktop | `Main`, `Plan`, `Plans`, `PlanWizard`, `PlanImport`, `Review`, `Workout`, `AiReview`, `Connections` | Từng task tương ứng |

Số liệu trong màn mẫu là dữ liệu mẫu (giả định hôm nay là thứ Năm 17/12/2026).
