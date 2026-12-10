# T11 · Dữ liệu lập plan và cổng chặn

| | |
|---|---|
| Giai đoạn | M2 · Dữ liệu |
| Module | profile |
| Phụ thuộc | T08, T09 |
| Nhãn | `science` |
| Màn hình mẫu | [`MPlanData`](../../design/screens/MPlanData.html), [`MOnboarding`](../../design/screens/MOnboarding.html) |
| Spec | spec §1 |

## Mục tiêu
App biết đủ hay thiếu dữ liệu cá nhân để lập plan, và chặn khi thiếu.

## Phạm vi
- Tính trạng thái 12 mục bắt buộc + mục không bắt buộc theo nguồn và hạn dùng (spec §1)
- Form nhập: race, lịch rảnh, lịch gym, đau hiện tại, chấn thương, PAR-Q+
- HRmax đo được: tìm từ activity 12 tháng
- Màn `MPlanData`, `MOnboarding`; API trả danh sách mục thiếu kèm cách lấy
- PAR-Q+ có câu "Có" thì chỉ cho plan chạy nhẹ và hiện khuyến nghị hỏi bác sĩ

Đổi phạm vi (Penn duyệt ngày 2026-12-10, chuẩn bị đa thiết bị cho bản public): lưu bảng khả năng theo thiết bị của từng người dùng (có HRV, giấc ngủ, nhịp tim nghỉ, nhịp tim khi chạy hay không). Mục không bắt buộc mà thiết bị không có thì hiện "thiết bị không hỗ trợ", không coi là thiếu. Cho nhập tay LTHR hoặc HRmax (nguồn "Người dùng nhập") hoặc xếp buổi test khi đồng hồ không đo được.

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Thiếu 1 mục bắt buộc thì nút lập plan bị khoá và ghi rõ mục thiếu
- [ ] Mục quá hạn hiện "Cần cập nhật"
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test hàm tính trạng thái (domain)
- E2E màn Dữ liệu lập plan trên iPhone

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Việc chuyển từ T12 (2026-12-08)
- Hồ sơ cần `measuredHrMax` và `lthr` (tuỳ chọn, đo được, không dùng 220 − tuổi) cho `hrZones`; có LTHR thì dùng Friel.
- Zod schema cho `BenchmarkCandidate`/`Performance` ở tầng route; domain throw `RangeError` với dữ liệu hỏng.
