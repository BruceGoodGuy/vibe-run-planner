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
- [x] Penn chốt công thức và cập nhật `docs/plan-engine-spec.md` trước khi code (Penn uỷ quyền cho AI, 2026-12-18)
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test domain cho công thức; E2E 2 profile

## Ghi chú
_Tạo 2026-12-18 khi làm T25 (AI tách phần chưa có căn cứ)._

- 2026-12-18 Penn: "Duyệt hết. Công thức thì dựa vào khoa học đưa giúp tôi." Plan được duyệt; công thức do AI đề xuất theo tài liệu, ghi ở spec §5 (mục "Mức sẵn sàng và đề xuất theo HRV").
- Quyết định (AI, Penn xem lại được):
  - Không làm điểm 0–100: không có công thức trọng số được kiểm chứng, và §11.3 tránh điểm tổng. Thay bằng mức Thấp/Vừa/Cao theo quy tắc, hiện từng lý do.
  - HRV: ln(HRV), TB 7 ngày (≥ 4 đêm) so với dải μ ± 0,5σ của 60 ngày trước (≥ 14 đêm) (Plews 2012/2013, Vesterinen 2016). Tim nghỉ: TB 7 ngày cao hơn nền 28 ngày từ 5 bpm. Ngủ: TB 7 đêm dưới 7 giờ (Watson 2015).
  - Nền tim nghỉ 28 ngày gồm cả 7 ngày gần nhất (đúng chữ spec), nên ngưỡng 5 bpm hơi khó chạm hơn nền tách riêng.
  - Body Battery bỏ: intervals.icu không trả, và không có căn cứ khoa học công khai.
  - Đề xuất HRV do người dùng bấm tạo (không tự tạo khi mở màn), xét bài nặng hôm nay và ngày mai, nguồn `readiness`, định dạng `runplanner.proposal.hrv-skip-hard/v1`, qua bộ kiểm tra §7 và hộp thư T28. Không cần migration (cột `source` đã có `readiness`).
- HRV cao hơn dải chỉ hiển thị, không tạo đề xuất (AI chọn; spec dòng "Theo HRV" sửa cho khớp). Vesterinen 2016 giảm tải ở cả hai chiều; Penn có thể đổi.
- Review: science-checker PASS (đã thêm nhãn bằng chứng từng dòng, ngưỡng lấy từ `READINESS_RULES`, test mép). security-reviewer PASS; Low chưa sửa: route chỉ có rate limit chung; số HRV lưu trong diff đề xuất (app chưa có luồng xoá/xuất dữ liệu, khi làm cần bao cả bảng `proposals`); seed test lỗi trả 500.

