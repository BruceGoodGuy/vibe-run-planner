# Plan T15 · Crazy mode

Planner lập 2026-12-10, Penn duyệt cùng ngày ("duyệt", đồng ý mọi mặc định, cho sửa spec và tăng `ENGINE_VERSION` 7 → 8). Làm sau T16 lượt 1 (dùng `validatePlan` cho property test). Hai lượt, một PR; lượt 2 chờ Penn duyệt kết quả lượt 1.

## Hiểu task

Plan ngắn cho race còn 7 ngày trở lên: phân nhánh theo số ngày, chọn dùng lại mốc hay xếp test, mục tiêu bằng `computeGoal({mode: 'crazy'})` (T13), lịch gồm test + hồi phục, tăng tải, taper, race. Lõi tái dùng bộ sinh T14 (tách layout giai đoạn tham số hoá; output plan thường giữ y hệt từng byte). Spec chưa có mục Crazy: quy tắc chỉ ở canvas `MCrazySetup` và §3.4, ví dụ canvas 44/38/24 trái spec (tuần đầu +16% > +10% §4.1; chạy dài 41% > 30%; taper giảm ~27% < 41% V09).

## Lượt 1: spec + contracts + domain + golden

- Spec: thêm §4.2 "Crazy mode" (nhãn Quy tắc app): nhánh, test, layout, taper, Full; sửa §8 "Crazy 21 ngày" thành 22.
- `packages/contracts/src/plan.ts`: `CrazyPlanInputSchema` (thêm `benchmarkChoice: 'reuse' | 'retest'`), DTO preview.
- `packages/domain/src/plan/`: tách lõi `scheduleWeeks`/`allocate`/`allocateTaper`/`assignQuality`/`traceWeeks` nhận layout + rules (commit riêng, 36 ca T14 + property không đổi kỳ vọng); `generate-crazy-plan.ts` + test; fixtures `crazy-{7,22,42}.ts` + golden test; `ENGINE_VERSION` 8.
- Đầu ra `CrazyPlan`: `branch: 'taper_only' | 'crazy' | 'use_standard'`, `daysToRace`, `benchmark {status: 'reuse'|'test_scheduled'|'none', flags, test?}`, `goal | null`, `goalUnavailableReason` (thêm `CRAZY_MARATHON_FINISH_ONLY`), `blocks`, tuần/buổi dùng `StandardPlanWeek`/`StandardWorkout` + `trace` §10. Lỗi `CRAZY_TOO_LONG {suggestion: 'standard'}`.
- Luồng: test 5K (3K nếu < 20 km/tuần, §4.1) ở slot hợp lệ đầu tiên từ ngày mai (tái dùng `scheduleBenchmark`, cách gym chân 48 giờ), sau test là E hồi phục; taper theo `taperStages` §4.1; khối giữa dùng `nextNormalTarget`/`volumeCeiling` (V04, +10%), không tuần hồi phục; goal đếm ngày từ ngày test (hoặc hôm nay nếu dùng lại mốc), `benchmark_pending` thì `REGENERATE_AFTER_TEST`.
- Nguồn số: tiến bộ 0,5% khi ≤ 27 ngày, ≥ 28 ngày 0 s + `PROGRESS_RULE_PENDING` (§3.4); Riegel 1,07 (§3.1); nhiệt (§3.5); ×1,02 / ×0,985 (§3.5); marathon cần chạy dài 24 km (§3.2); taper 41–60% (§4.1); V04 1,30; T ≤ 10%, I ≤ 8%; 2 bài nặng, cách 48 giờ; chạy dài ≤ 30%; dừng gym chân 7 ngày trước race; mốc hết hạn 6 tuần (§1.1); điều kiện mốc §2.2.

## Lượt 2: worker + web + e2e

- `POST /api/plans/crazy/preview` (Zod strict, phiên, rate limit); `ENV=test` nguồn giả, production 409 `plan_inputs_unavailable` tới T11. `modules/engine/index.ts` export `canonicalJson`/`withHash`.
- 4 màn `MCrazySetup/Test/Goal/Plan` bằng `packages/ui`, route `/plans/crazy/*`; tab Plan vẫn tắt. Không lưu plan, nút "Duyệt và đẩy lên đồng hồ" tắt kèm lý do (T26 lưu, T18 đẩy). Bỏ biểu đồ pace từng km (T20/T24) và khối AI (T23).
- `e2e/crazy-mode.spec.ts` (iphone-14-pro-max + desktop, axe, đóng băng 17/12/2026).

## Mặc định Penn đã duyệt

1. Tiêu chí "km tuần 44/38/24" đổi thành "tái tạo đúng cấu trúc ví dụ canvas (ngày test 19/12, các khối, taper 10 ngày từ 31/12, các buổi chính), số theo spec" (tiền lệ T13).
2. Nhánh: < 7 ngày chỉ taper; Crazy từ 7 ngày tới mức tối thiểu của plan thường − 1 (5K/10K 7–41, HM 7–55, marathon 7–83); màn ghi ngưỡng theo cự ly.
3. Cần đủ test + 1 ngày hồi phục + taper §4.1; không đủ thì không test: dùng mốc hợp lệ nếu có, không có thì chỉ E theo HR/RPE, không có mục tiêu thời gian. Không rút taper, không nới V09.
4. < 7 ngày: dùng mốc nếu còn hợp lệ (≤ 6 tuần); hết hạn thì không có mục tiêu thời gian, chỉ taper E. Chiến thuật pace chỉ hiện pace mục tiêu đều.
5. Mốc usable: Penn chọn dùng lại; cờ `HOT`, thiếu ngủ hoặc gym chân 48 giờ thì chọn sẵn "Test lại"; không usable/hết hạn thì buộc test.
6. Hai lượt như trên.
7. Số buổi/tuần (3/4/5) chỉ hiển thị từ lịch rảnh, không thêm trường contract.
8. Full có chạy dài < 24 km: vẫn lập plan, `goal = null` + `CRAZY_MARATHON_FINISH_ONLY`, ghi "về đích an toàn", gợi ý HM.
9. Tiến bộ từ 28 ngày: 0 s + `PROGRESS_RULE_PENDING` (§3.4).
10. Golden 7/22/42 ngày trong `packages/domain/src/plan/fixtures/`; T17 chuyển sau.

## Không đưa vào (không có nguồn)

"km 1 không nhanh hơn 4:15", chiến thuật "4:45 / 4:43 / 4:41", "Km tăng tối đa 16%", "giảm khoảng 45%", nhãn "Có nghiên cứu" cho cả ô Nguyên tắc, "taper 8–14 ngày".
