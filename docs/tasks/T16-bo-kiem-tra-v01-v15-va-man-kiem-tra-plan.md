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
- [x] Plan cố ý vi phạm từng quy tắc đều bị bắt đúng mã
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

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
- Quyết định: giữ fixture trong `worker/modules/test-support/` và giữ luật phụ thuộc hiện hành. Code-reviewer xác nhận luật `worker-testing-only-in-tests` chủ đích chặn Worker import từ `worker/testing/`.
- Giữ T16 `doing` để Claude soát bảo mật, khoa học và giao diện trên PR nháp #28. Soát kỹ giới hạn DTO, việc chọn nguồn giả theo chế độ và cách UI trình bày ngưỡng V04/V09 từ số validator.

### Sửa lượt 2 (Codex, 2026-12-10)

- API chấp nhận bán marathon 21.097,5 m. Cả hai nguồn nhận cùng `userId` phiên, port ngày dùng `LocalDate`, đầu vào sai schema và DTO bị từ chối trả mã 409 tương ứng. Có ca test cho readiness sai, inputs sai, race quá gần và DTO sai.
- V04 dùng km mục tiêu quy đổi đủ tuần do bộ sinh ghi khi tuần cụt thiếu slot rảnh, theo mặc định câu 1 Penn đã duyệt. V04, V09 và V14 trả `null` cho số đo không tính được, giữ kết quả chặn và engine v7.
- Màn kiểm tra hiện số đo tối đa một chữ số lẻ cho các ngưỡng phần trăm và giữ đúng phía ngưỡng theo kết quả kiểm. V09 hiện phần trăm giảm, V12 ghi rõ số giây tiến bộ và thời lượng từ một giờ dùng `h:mm:ss`. Nút Duyệt vẫn nhận focus khi khoá để đọc lý do. Khi đạt, bấm nút hiện trạng thái chờ tính năng lưu plan ở T26.
- `pnpm check` đạt 869 ca, gồm 31 ca validator và property test. `pnpm test:e2e` đạt 188 ca, gồm 4 ca T16 trên iPhone 14 Pro Max và desktop. Còn 1 ca unit/integration và 4 ca e2e được skip sẵn. Golden chưa có fixture (T17).
- Security-reviewer và ui-reviewer đạt. Science-checker xác nhận code theo quy tắc đã duyệt và ghi nhận một câu trong spec còn lệch. T16 giữ `doing` trên PR nháp #28.
- Việc cho T11/T25: khi nối nguồn D1 thật cho plan-check, lọc truy vấn theo `userId` của phiên và giữ DTO strict.
- Việc cho T26: đưa kiểu trace của domain thành schema Zod trong contracts để `WorkoutWhyTrace` dùng chung. Bổ sung số ngày taper vào DTO và hiển thị ở V09. Nối thao tác lưu và kích hoạt plan.
- Penn đã duyệt đồng bộ spec §7. Hook của phiên chặn ghi file vì chưa bật `RUN_PLANNER_ALLOW_PROTECTED=1`. Câu V04 còn cần cập nhật thành “Tuần không có ngày rảnh dùng km mục tiêu quy đổi đủ tuần do bộ sinh ghi.”


### Soát xét cuối (Claude, 2026-12-10)

- security-reviewer ĐẠT (không có Phải sửa). science-checker: lệch duy nhất là câu V04 ở spec §7, Claude đã sửa thành "dùng km mục tiêu quy đổi đủ tuần do bộ sinh ghi" theo quyết định câu 1. code-reviewer và ui-reviewer: các mục Phải sửa (bán marathon 21.097,5 m, V04 hiện "30%" cạnh "< 30%") đã sửa trong 6d1dbd8..0b1e26a.
- Nhãn V06 "Quy tắc app" giữ theo spec §7 đã duyệt, dù màn mẫu ghi "Nghiên cứu".
- T16 chuyển `review`.
