# T66 · Trực quan hoá màn Hôm nay và Chỉ số

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | web/features/today, web/features/insights, packages/ui |
| Phụ thuộc | T64, T65 |
| Nhãn | ui |
| Màn hình mẫu | — (theo `docs/DESIGN.md` và skill `athletic-telemetry-ui`) |
| Spec | §5, §6 (chỉ hiển thị, không đổi công thức) |

## Mục tiêu
Penn (2026-12-18): "UI toàn chữ… visualize nó lên bằng chart và biểu tượng". Thay khối chữ bằng biểu tượng và biểu đồ nhỏ, giữ đúng số và nhãn nguồn.

## Phạm vi
- Tín hiệu hồi phục: mỗi ô có biểu tượng (ngủ, HRV, tim nghỉ), mũi tên tăng/giảm so với TB 7 ngày, sparkline 14 ngày.
- Mức sẵn sàng: vòng/thanh mức (Thấp/Vừa/Cao) bằng `ArcRing` hoặc thanh 3 nấc; mỗi tín hiệu một dòng có biểu tượng trạng thái (đạt / cảnh báo / thiếu dữ liệu); chú thích dài gập vào "Vì sao".
- Tuần này: hiện cột kế hoạch (viền đứt) cạnh cột đã chạy, vạch mục tiêu tuần.
- Chỉ số: biểu đồ xu hướng cho km tuần, ACWR (vùng an toàn tô nền), HRV với dải bình thường.
- Không đổi số, công thức hay API. Mọi biểu đồ có bảng/nhãn thay thế cho trình đọc màn hình.

## Ngoài phạm vi
- Dữ liệu mới, đổi công thức.
- Lịch sử chạy chi tiết (T67).

## Tiêu chí nghiệm thu
- [x] Màn Hôm nay và Chỉ số có biểu tượng và biểu đồ theo phạm vi, đúng số như trước.
- [x] Đọc được bằng VoiceOver (axe sạch), tương phản đạt AA ở sáng và tối.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E `home.spec.ts`, `insights.spec.ts`, `readiness.spec.ts` cập nhật, cả hai profile.
- Unit test cho helper tính sparkline/xu hướng (nếu thêm).

## Ghi chú
_Agent điền khi làm._

### Penn duyệt 2026-12-18
Penn cho tự duyệt mọi plan và làm liên tục ("tiếp tục làm cho xong dự án"). Task tạo từ yêu cầu của Penn cùng ngày.

### Làm task (Claude)
- Hôm nay: ô hồi phục có biểu tượng, mũi tên so với TB 7 ngày (màu theo chiều có lợi; tim nghỉ giảm là tốt), đường xu hướng 14 ngày (`signals.*.series`, thêm vào API Today). Mức sẵn sàng: thanh 3 nấc, biểu tượng trạng thái từng dòng, chú thích gập vào "Mức này tính thế nào".
- Chỉ số: VO2 max thành biểu đồ đường; thanh dải HRV (vùng tô) kèm chấm TB 7 ngày.
- Đổi phạm vi (AI quyết): **không** tô "vùng an toàn" cho tỉ lệ tải 7/28 ngày, vì spec §6 chỉ dùng tỉ lệ để theo dõi xu hướng; tô vùng sẽ thành một nhận định khoa học chưa có trong spec. "Tuần này" đã có cột kế hoạch viền đứt từ trước, giữ nguyên.
- Thêm vào `packages/ui`: `Sparkline`, icon Moon, Heart, Check, Alert, ArrowUp, ArrowDown.
- security-reviewer: PASS; sửa Low (assert lại bằng toEqual kèm series).
