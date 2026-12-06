# Thiết kế

Hệ thống thị giác: **Swiss Athletic Telemetry**. Chi tiết token và component nằm trong skill `.claude/skills/athletic-telemetry-ui/SKILL.md`; Claude tự nạp skill này khi làm giao diện. File này ghi các quy tắc bổ sung đã chốt sau khi rà accessibility và tối ưu cho iPhone.

Màn hình mẫu đã chốt nằm trong `design/` (mở `design/index.html`). Đây là nguồn sự thật cho bố cục; xem `design/README.md` để biết cách dùng.

## 1. Bảng màu theo vai trò (không thêm màu ngoài bảng này)

| Vai trò | Màu |
|---|---|
| Chữ chính / phụ | `#111318` / `#5E6675` |
| Viền ô nhập (đạt 3:1) | `#7D8799` |
| Viền và icon trang trí, **không dùng cho chữ** (2,9:1) | `#8C95A6` |
| Đường kẻ / rãnh / nền phụ / nền trang | `#E2E7F0` / `#D9E0EC` / `#EDF1F7` / `#F6F8FB` + lưới 32 px |
| Thương hiệu, nút chính, đang chọn, dữ liệu | `#0038FF`; hover `#002ECC` |
| Dải dữ liệu 1 màu (heatmap, giai đoạn) | `#EEF3FF` `#A9BFFF` `#2E5BFF` `#0038FF` `#0026B3` |
| Nhấn | `#9BE12C`: **chỉ** cho "hôm nay", hàng đang chọn và chỉ số cao nhất. Không dùng cho chữ trên nền trắng hay nền xanh |
| Trạng thái (luôn đi kèm chữ) | Tốt `#146C34` / `#E6F4EA` · Cảnh báo `#92400E` / `#FEF3C7` · Lỗi `#B91C1C` / `#FEE2E2` |
| Chữ trên nền cobalt | `#FFFFFF`, hoặc trắng độ mờ 0,88 trở lên |

## 2. Quy tắc cứng

- **Tương phản:** chữ đạt 4,5:1, chữ lớn (từ 24 px, hoặc từ 18,66 px đậm) đạt 3:1. Viền ô nhập và icon mang nghĩa đạt 3:1.
- **Chữ:** nhỏ nhất 12 px. Ô nhập 16 px để iOS không tự phóng to.
- **Vùng bấm:** tối thiểu 44 × 44 px. Link nằm trong đoạn văn được miễn.
- **Nút:** bo tròn hai đầu. Nút chính có chữ in hoa. Mỗi màn hình chỉ có một nút chính.
- **Focus:** viền `3px #0038FF`, cách `2px`. Trên nền cobalt thì viền màu trắng.
- **Kích thước màn hình:** khung chuẩn 430 × 932 (iPhone 14 Pro Max); vẫn phải dùng được ở 375 px.
- **Vùng an toàn:**
  - thanh tab: `padding-bottom: max(22px, env(safe-area-inset-bottom))`;
  - thanh "Quay lại" dính đầu: `padding-top: max(8px, env(safe-area-inset-top))`;
  - **chỉ chừa vùng an toàn một lần**: màn có thanh dính đầu thì nội dung bên dưới không cộng thêm.
- **Nhãn nguồn số liệu**, bắt buộc bên cạnh mỗi số liệu:
  - `Garmin`: số đo từ đồng hồ;
  - `Tính trong app` hoặc `Công thức trong app`: số do code tính;
  - `Quy tắc app`: ngưỡng app tự đặt, không có nghiên cứu trực tiếp;
  - `AI`: nội dung do AI viết, **chỉ** dùng cho nhận xét, không dùng cho con số.
- **Không có trong giao diện:** emoji làm icon, gradient trang trí, "xác suất đạt", "điểm tổng" của buổi chạy.

## 3. Màn hình và artboard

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
