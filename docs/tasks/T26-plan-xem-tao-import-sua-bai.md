# T26 · Plan: xem, tạo, import, sửa bài

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | plans, web |
| Phụ thuộc | T16, T15 |
| Nhãn | — |
| Màn hình mẫu | [`MPlan`](../../design/screens/MPlan.html), [`MPlans`](../../design/screens/MPlans.html), [`MPlanWizard`](../../design/screens/MPlanWizard.html), [`MPlanImport`](../../design/screens/MPlanImport.html), [`MWorkoutEdit`](../../design/screens/MWorkoutEdit.html), [`Plan`](../../design/screens/Plan.html), [`Plans`](../../design/screens/Plans.html), [`PlanWizard`](../../design/screens/PlanWizard.html), [`PlanImport`](../../design/screens/PlanImport.html) |
| Spec | spec §4, §7 |

## Mục tiêu
Quản lý plan đầy đủ.

## Phạm vi
- Danh sách plan, plan theo tuần (hàng lưới, tuần này tô lime)
- Wizard tạo plan thường (dùng engine, hiện kiểm tra mục tiêu)
- Import JSON `runplanner.plan/v1` (Zod, giới hạn 256 KB) qua validator
- Sửa một bài (chạy lại validator)

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Plan import vi phạm quy tắc Chặn không kích hoạt được
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E 2 profile
- Unit test schema import

## Ghi chú
### Claude duyệt thay Penn ngày 2026-12-12 (Penn uỷ quyền)

1. V13 phát lại từ snapshot gồm cả chỉ dẫn import hoặc sửa. Spec §0 đã định nghĩa snapshot là toàn bộ đầu vào.
2. Import v1 dùng mốc hợp lệ, bắt đầu hôm nay, tối đa 182 ngày, nhận chỉ dẫn theo vùng và từ chối trường ngoài schema.
3. Khi đầu vào đổi, phải xem lại nháp. Khi sửa plan đang áp dụng, giữ mốc lịch sử của snapshot và kiểm lại điều kiện an toàn hiện hành.
4. Kích hoạt thủ công. Có thể dời một bài trong cùng tuần và giai đoạn. Xếp hàng, tạm dừng, sửa hàng loạt và xoá bài ngoài T26.

- Lượt 1 tạo, lưu, xem và kích hoạt plan từ engine, gồm Crazy.
- Lượt 2 import JSON và phát lại từ chỉ dẫn import.
- Lượt 3 sửa từng bài, phát lại từ chỉ dẫn sửa và kiểm khi ghi.

### Để Penn xem lại

- Thay trạng thái xếp hàng bằng bản nháp. Xác nhận thủ công khi thay plan đang áp dụng.
- Wizard dùng bốn cự ly của engine, lịch rảnh và gym từ hồ sơ. Các mức thời gian mục tiêu do engine tính.
- Trạng thái đồng hồ là “Chưa hỗ trợ đồng bộ đồng hồ”. Ngày đã qua hiển thị “Chưa đối chiếu buổi chạy”.
- Điểm vào import và sửa bài sẽ có ở lượt 2 và lượt 3.
- Bảng desktop mở hàng tuần để xem các bài. Cột xem trước của wizard hiện sau khi tính lịch. Nút kích hoạt nằm sau các quy tắc kiểm tra.
- Worker giới hạn plan thường trong 366 ngày để giới hạn thời gian sinh lịch và kích thước dữ liệu lưu.
