# T65 · Điểm sẵn sàng và đề xuất đổi bài theo HRV

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | readiness, web |
| Phụ thuộc | T25, T28 |
| Nhãn | `science` |
| Màn hình mẫu | [`MToday`](../../design/screens/MToday.html) |
| Spec | spec §5 (cần bổ sung) |

## Mục tiêu
Phần của T25 chưa có căn cứ trong spec: điểm sẵn sàng 0–100 và đề xuất đổi bài nặng khi HRV ngoài dải bình thường.

## Phạm vi
- Công thức điểm sẵn sàng (thành phần, trọng số, ngưỡng "Thấp/Vừa/Cao"). Spec chưa có; §11.3 còn tránh điểm tổng.
- Dải HRV bình thường theo smallest worthwhile change (spec §5 chỉ ghi "từ ít nhất 14 đêm"), ví dụ TB 7 ngày so với TB 60 ngày ± 0,5 × SD (Plews 2012, Vesterinen 2016).
- Body Battery: chưa có trong dữ liệu đồng bộ (cần xác nhận intervals.icu có trả, và migration).
- Đề xuất "đổi bài nặng thành chạy nhẹ" theo HRV đi qua hộp thư đề xuất (T28) và bộ kiểm tra §7.

## Ngoài phạm vi
- Phần T25 đã làm: bài hôm nay, tuần này, từng tín hiệu (ngủ, HRV, tim nghỉ) so với TB 7 ngày trước.

## Tiêu chí nghiệm thu
- [ ] Penn chốt công thức và cập nhật `docs/plan-engine-spec.md` trước khi code
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test domain cho công thức; E2E 2 profile

## Ghi chú
_Tạo 2026-12-18 khi làm T25 (AI tách phần chưa có căn cứ). Chờ Penn chốt._
