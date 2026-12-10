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

**Đổi phạm vi (Penn duyệt ngày 2026-12-09)** — Hiệu chỉnh thời gian mục tiêu ngày đua của T13 cho 5K, 10K và HM theo công thức đối chiếu VDOT O2. Dự báo trên 35°C dùng mức cộng của 35°C.

## Phạm vi
- Thu số liệu từ VDOT O2 (bật Temperature): nhiều mốc × nhiều nhiệt độ (gồm 20–35°C), mỗi điểm có ảnh chụp và ngày truy cập
- Tìm hiểu mô hình: nhiệt độ hay chỉ số nào (có độ ẩm không), bắt đầu từ mức nào, có khác theo cự ly không
- Quyết định với Penn: dùng mô hình Daniels, hay tiếp tục không hiệu chỉnh; cân nhắc người đã quen nóng
- Nếu dùng: bảng hằng số sinh sẵn, hàm thuần, cờ trên giao diện, cập nhật spec §3.3, §11.2
- Nhiệt **ngày race** theo dự báo (mở rộng từ T13, Penn duyệt 2026-12-08): dòng `HEAT_NOT_APPLIED` của `computeGoal` hiện là 0 s; xét thay bằng mô hình Daniels, cập nhật spec §3.5

**Đổi phạm vi (Penn duyệt ngày 2026-12-09)** — Đối chiếu cả hai chiều, triển khai chiều dự báo trong `computeGoal`. Kết quả có số giây, đầu vào, nguồn và cờ ngoài miền để giao diện dùng. Mốc thành tích và VDOT dùng thời gian đo thực tế.

## Ngoài phạm vi
- Hiệu chỉnh độ cao (Altitude)
- Hiệu chỉnh mốc thành tích hoặc VDOT

## Tiêu chí nghiệm thu
- [x] Mọi con số có nguồn (ảnh VDOT O2 hoặc tài liệu Daniels), test đối chiếu từng điểm
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test đối chiếu với số liệu VDOT O2 có nhiệt độ

## Ghi chú
- Giữ mô hình El Helou làm tham khảo tại `packages/domain/src/benchmark/normalize.ts` và `heat-adjustment.ts`. Bỏ yêu cầu trường hồ sơ `heatReference` khỏi T11.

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

### Penn duyệt lượt 3 ngày 2026-12-09

1. Dự báo trên 35°C giữ mức cộng của 35°C và ghi `RACE_HEAT_OUTSIDE_MODEL`. Penn duyệt cập nhật spec §3.5 và kiểm thử.
2. Nén 120 PNG trước khi hoàn tất PR #18. Penn sẽ merge bằng squash.

### Kết quả review ngày 2026-12-09

- `pnpm check` đạt 645 test. `pnpm test:e2e` đạt 125 test trên iPhone 14 Pro Max và desktop. Ca passkey dành cho Chromium được cấu hình chỉ chạy trên Chromium.
- `science-checker` KHỚP SPEC. Đối chiếu độc lập 120 giá trị nguồn, sai số tối đa 0 giây. Unit test của engine đối chiếu riêng 60 lượt dự báo, gồm 6 lượt kiểm ngoài lưới. Lệnh `test:golden` chạy thành công, project golden chưa có fixture ở giai đoạn này.
- `security-reviewer` ĐẠT. Gitleaks, OSV Scanner và Semgrep qua; Playwright bảo mật đạt 50 test. Rà lại thay đổi cuối của schema và không phát hiện vấn đề mới.
- `code-reviewer` xác nhận hai góp ý đã xử lý. Mục tiêu task phản ánh đúng phạm vi dự báo ngày đua. `HEAT_FORECAST` dùng chung miền nhiệt với domain và kiểm tra số giây không âm, nguồn cùng mức bằng chứng.
- Sau review PR #18, Penn duyệt chặn mức cộng ở 35°C kèm `RACE_HEAT_OUTSIDE_MODEL`, dùng nhiệt độ thô và chỉ làm tròn số giây. Đưa cự ly và hệ số vào `GOAL_RULES`, sinh 60 lượt dự báo thành dữ liệu TypeScript và thêm kiểm thử 25,5°C, phép chặn, cùng tính đơn điệu trên toàn miền đầu vào.
- Nén 120 ảnh PNG bằng Oxipng và pngquant, từ 12.823.827 xuống 2.844.058 byte. Xác minh thời gian kết quả sau nén cho cả 120 ảnh bằng OCR hoặc kiểm tra trực quan.
- Rà lại sau khi sửa PR #18: code-reviewer không phát hiện lỗi, security-reviewer đạt và science-checker xác nhận khớp §3.5. Cả 60 điểm TypeScript trùng dữ liệu gốc và 103 test goal đạt.
- Sau khi đồng bộ T36 qua `origin/main` cục bộ (`45ed7c9`), `pnpm check` đạt 658 test và bộ kiểm nhị phân xác nhận 120 file trong ngưỡng.
