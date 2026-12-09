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
- Nhiệt **ngày race** theo dự báo (mở rộng từ T13, Penn duyệt 2026-12-08): dòng `HEAT_NOT_APPLIED` của `computeGoal` (mục tiêu T13) hiện là 0 s; xét thay bằng mô hình Daniels, cập nhật spec §3.5

## Ngoài phạm vi
- Hiệu chỉnh độ cao (Altitude)

## Tiêu chí nghiệm thu
- [ ] Mọi con số có nguồn (ảnh VDOT O2 hoặc tài liệu Daniels), test đối chiếu từng điểm
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test đối chiếu với số liệu VDOT O2 có nhiệt độ

## Ghi chú
- Tạo từ T12 (2026-12-08). Code El Helou ở `packages/domain/src/benchmark/normalize.ts` và `heat-adjustment.ts` (không export) có thể dùng để so sánh. Nếu bỏ hẳn El Helou thì xoá hai file này.
- Trường hồ sơ `heatReference` (đã ghi ở T11) chỉ cần nếu mô hình được chọn phân biệt nam/nữ.

### Penn duyệt lượt 1 ngày 2026-12-09

- Codex hỏi duyệt thu mẫu và đối chiếu hai chiều trước khi quyết định áp dụng. Penn duyệt lượt 1 cho tài liệu và số liệu. `packages/domain`, `packages/contracts` và `docs/plan-engine-spec.md` nằm ngoài lượt này.
- Chốt lưới trước khi đo và lưu từng lượt cùng ảnh, ngày truy cập trong [thư mục T33](T33/README.md). Codex thử thu qua trình duyệt. Nếu không truy cập được thì Penn chụp theo danh sách.
- Mục tiêu ba mức thuộc T13 (`computeGoal`). Nếu lượt sau cần đổi golden fixture hoặc `ENGINE_VERSION`, xin Penn duyệt riêng từng việc trước khi sửa. Quyền sửa spec cũng cần duyệt riêng.
- Đồng bộ T35 sang `done` theo PR #17 đã merge.

### Đối chiếu lưới ngày 2026-12-09

- Penn cung cấp JSON và ảnh cho 120 lượt. Penn chụp lại 9 ảnh trắng và 4 ảnh bị che cùng ngày. Cả 120 lượt đã đối chiếu đủ qua ảnh trong [thư mục T33](T33/README.md#kết-quả-đối-chiếu).
- Công thức suy ra từ lưới dùng `round(inputTimeS × max(temperatureC − 15, 0) / 360)`, cộng cho chiều thuận và trừ cho chiều ngược. Công thức khớp đến giây trên cả 108 lượt lưới chính và 12 lượt kiểm riêng. Chờ Penn quyết định phạm vi áp dụng ở lượt 2.

### Penn duyệt lượt 2 ngày 2026-12-09

- Chỉ áp dụng chiều dự báo của VDOT O2 cho mục tiêu ngày đua T13 ở 5K, 10K và HM trong dải 15–35°C. Mốc thành tích dùng thời gian đo được để tra VDOT.
- Penn duyệt riêng việc cập nhật `docs/plan-engine-spec.md` theo phạm vi trên và việc tăng `ENGINE_VERSION` từ 2 lên 3. Mọi thay đổi golden fixture vẫn cần duyệt riêng nếu phát sinh.
