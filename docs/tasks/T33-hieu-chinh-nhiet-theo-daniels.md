# T33 · Hiệu chỉnh nhiệt theo mô hình Daniels

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain |
| Phụ thuộc | T12 |
| Nhãn | `science` |
| Màn hình mẫu | — |
| Spec | spec §2.1, §3.3, §3.5, §11.2 |

## Mục tiêu
Hiệu chỉnh mốc chạy trong nóng bằng mô hình nhiệt của chính Daniels (ô Temperature trong Advanced Features của máy tính VDOT O2), cùng hệ với bảng VDOT, thay cho việc hiện không hiệu chỉnh.

## Phạm vi
- Thu số liệu từ VDOT O2 (bật Temperature): nhiều mốc × nhiều nhiệt độ (gồm 20–35°C), mỗi điểm có ảnh chụp và ngày truy cập
- Tìm hiểu mô hình: nhiệt độ hay chỉ số nào (có độ ẩm không), bắt đầu từ mức nào, có khác theo cự ly không
- Quyết định với Penn: dùng mô hình Daniels, hay tiếp tục không hiệu chỉnh; cân nhắc người đã quen nóng
- Nếu dùng: bảng hằng số sinh sẵn, hàm thuần, cờ trên giao diện, cập nhật spec §3.3, §11.2
- Nhiệt **ngày race** theo dự báo (mở rộng từ T13, Penn duyệt 2026-12-08): dòng `HEAT_NOT_APPLIED` của `computeGoal` hiện là 0 s; xét thay bằng mô hình Daniels, cập nhật spec §3.5

## Ngoài phạm vi
- Hiệu chỉnh độ cao (Altitude)

## Tiêu chí nghiệm thu
- [ ] Mọi con số có nguồn (ảnh VDOT O2 hoặc tài liệu Daniels), test đối chiếu từng điểm
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test đối chiếu với số liệu VDOT O2 có nhiệt độ

## Ghi chú
_Claude điền khi làm._

- Tạo từ T12 (2026-12-08). Code El Helou ở `packages/domain/src/benchmark/normalize.ts` và `heat-adjustment.ts` (không export) có thể dùng để so sánh. Nếu bỏ hẳn El Helou thì xoá hai file này.
- Trường hồ sơ `heatReference` (đã ghi ở T11) chỉ cần nếu mô hình được chọn phân biệt nam/nữ.
