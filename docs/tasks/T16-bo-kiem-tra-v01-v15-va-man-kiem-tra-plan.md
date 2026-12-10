# T16 · Bộ kiểm tra V01–V15 và màn Kiểm tra plan

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain, engine |
| Phụ thuộc | T14 |
| Nhãn | `science` |
| Màn hình mẫu | [`MPlanCheck`](../../design/screens/MPlanCheck.html) |
| Spec | spec §7, §10 |

## Mục tiêu
Mọi plan và mọi đề xuất đều qua 15 quy tắc; kết quả hiện minh bạch.

## Phạm vi
- Hàm `validatePlan` trả kết quả từng quy tắc: giá trị, ngưỡng, nguồn, mức bằng chứng, chặn/cảnh báo
- Màn `MPlanCheck`; nút Duyệt bị khoá khi có quy tắc Chặn không đạt
- Mục "Vì sao có bài này" trong chi tiết buổi đọc từ `trace`

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Plan cố ý vi phạm từng quy tắc đều bị bắt đúng mã
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test 15 quy tắc, mỗi quy tắc có ca đạt và ca vi phạm

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt ngày 2026-12-10

- Plan: [T16/plan.md](T16/plan.md). Penn: "duyệt", đồng ý mọi mặc định (11 câu), cho sửa spec §7 và tăng `ENGINE_VERSION` nếu property test bắt lỗi bộ sinh.
- Hai lượt trên cùng nhánh và PR. Lượt 1: contracts + domain + science-checker. Lượt 2 (worker, web, e2e) chỉ làm sau khi Penn duyệt kết quả lượt 1.

### Lượt 1 xong (Claude, 2026-12-10)

- `packages/contracts/src/plan-check.ts` (`PlanCheck`, 15 kết quả theo thứ tự, `approvable` khớp kết quả), `packages/domain/src/validate/` (`validatePlan`, `isApprovable`, `isHardWorkout`), spec §7 thêm cột Mức, Bằng chứng và các quy tắc app.
- Test: mỗi mã có ca đạt và ca vi phạm, ca biên (V04 đúng 1,30; V07 90/91 phút; V09 cao/thấp; V12 không áp dụng; V01 thiếu nhóm, dự báo nhiệt). Property: 1.500 mẫu × 4 trường hợp (HRmax/LTHR ngẫu nhiên) đều qua mọi quy tắc Chặn, không phải sửa engine. `pnpm check` 833 ca.
- Science-checker lượt 1: LỆCH SPEC nhẹ. Đã sửa: V01 bắt buộc đủ nhóm, V11 ánh xạ pace/HR viết độc lập (thêm Friel, test LTHR, PAR-Q+ không chấm E theo pace), V14 đoạn T/I thiếu mét không đạt, hằng số lấy từ `STANDARD_PLAN_RULES` (`maxHardPerWeek`), bỏ nguồn Seiler (§9 chưa có), V06 đổi sang Quy tắc app (tham khảo Stöggl).
- `pnpm test:golden` chưa có fixture nào (`--passWithNoTests`): thuộc T17.

Câu hỏi sau lượt 1 (Penn "duyệt" 2026-12-10: giữ cả 6 mặc định, cho làm lượt 2: API `GET /api/plan-check/draft`, màn `MPlanCheck`, `WorkoutWhy`, e2e):

1. Tuần không có ngày rảnh nào (tuần cụt đầu/cuối): V04 quy đổi bao nhiêu km? Mặc định: giữ số km mục tiêu bộ sinh ghi. Tính 0 thì chặt hơn nhưng làm vài plan T14 không đạt, phải sửa engine và tăng `ENGINE_VERSION`.
2. Buổi E thường (không phải ngày chạy dài) trên 90 phút có tính là bài nặng không? Mặc định: không (chỉ chạy dài). Tính có thì phải sửa bộ sinh.
3. V12 đếm lại tuần chất lượng theo §3.4 thay vì tin `qualityWeeks` (chỉ chặn trên bằng số tuần thường)? Mặc định: giữ, V13 bù cho plan do bộ sinh tạo.
4. V13 với plan đã sửa tay/đề xuất AI (§7 chạy cả sau khi sửa) luôn không đạt. Mặc định: để T26 quy định (lưu chuỗi sửa trong snapshot rồi phát lại).
5. V14: Daniels giới hạn I ở "8% km tuần hoặc 10 km, lấy số nhỏ hơn"; spec bỏ vế 10 km. Mặc định: giữ spec.
6. Nielsen 2014 (V04) chỉ xét người mới chạy, nghiên cứu quan sát. Mặc định: giữ nhãn Nghiên cứu.

### Lượt 2 (Codex, 2026-12-10)

- Worker thêm `PlanInputSource` và `PlanReadinessSource`. `GET /api/plan-check/draft` kiểm phiên, sinh plan thường và chạy V01–V15. DTO Zod chặt chỉ gồm kết quả kiểm tra, cự ly và số ngày tới race. Response có `Cache-Control: no-store`. Nguồn mẫu cố định ngày 17/12/2026 chỉ hoạt động khi `ENV=test`. Production trả 409 `plan_inputs_unavailable` tới khi có nguồn T11.
- Màn `/plans/check` dùng các thành phần `packages/ui`. Nút Duyệt plan bị khoá và nêu mã quy tắc Chặn không đạt. Khi bật, nút đang chờ T26 nối lưu và kích hoạt. Link đầu màn trỏ về `/plans`, đến màn Hôm nay trong khung hiện tại vì T26 chưa dựng trang Plan. `WorkoutWhy` đọc trực tiếp trace, chờ T26 gắn vào chi tiết buổi.
- So với mẫu, màn hiện phiên bản engine và kết quả tính thật, bỏ hash và giờ tính minh hoạ, bỏ thẻ ACWR cùng hai câu về nới pace và trần Crazy. Thanh đáy dùng Duyệt plan và bổ sung lý do khi bị khoá. Các hàng có chữ trạng thái cạnh icon.
- `pnpm check` đạt 842 ca, 1 ca được bỏ qua sẵn. Golden chưa có fixture (T17). `pnpm test:e2e` đạt 188 ca, 4 ca được bỏ qua sẵn, gồm 4 ca T16 qua axe, vùng bấm 44 px và khung 375 px trên iPhone 14 Pro Max và desktop.
- Fixture có kiểu nằm trong `worker/modules/test-support/` vì luật `worker-testing-only-in-tests` chặn Worker import từ `worker/testing/`. CHỜ PENN: nếu cần đúng đường dẫn `worker/testing/`, có duyệt thay đổi luật phụ thuộc để cho phép riêng fixture tổng hợp mà Worker dùng trong `ENV=test` không?
- Giữ T16 `doing` để Claude soát bảo mật, khoa học và giao diện trên PR nháp #28. Soát kỹ giới hạn DTO, việc chọn nguồn giả theo chế độ và cách UI trình bày ngưỡng V04/V09 từ số validator.

