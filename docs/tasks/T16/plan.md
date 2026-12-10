# Plan T16 · Bộ kiểm tra V01–V15 và màn Kiểm tra plan

Planner lập 2026-12-10, Penn duyệt cùng ngày ("duyệt", đồng ý mọi mặc định, cho sửa spec §7). Chia hai lượt trên cùng nhánh và PR; lượt 2 chỉ làm sau khi Penn duyệt kết quả lượt 1.

## Hiểu task

`validatePlan` thuần trong `packages/domain` chạy lại 15 quy tắc spec §7 trên plan T14 + snapshot, **độc lập với bộ sinh** (tính lại, không tin cờ `hard` hay số bộ sinh tự ghi). Mỗi quy tắc trả: giá trị thực, ngưỡng, nguồn, mức bằng chứng, Chặn/Cảnh báo, chỗ vi phạm (tuần, ngày). Màn `MPlanCheck` khoá Duyệt khi còn quy tắc Chặn chưa đạt. Khối "Vì sao có bài này" đọc `trace` (spec §10). Đóng tiêu chí còn mở của T14 "Mọi plan sinh ra qua V01–V15".

## Lượt 1: contracts + domain (+ science-checker)

- `packages/contracts/src/plan-check.ts`: `RuleCodeSchema` (V01–V15), `RuleResultSchema` (status `pass|fail|not_applicable`, severity `block|warn`, evidence dùng `EvidenceLevelSchema`, `sources`, `actual`/`threshold`, `violations[]`), `PlanCheckSchema` (`engineVersion`, `results`, `approvable`), `RequiredDataItemSchema` cho V01. Export + test parse.
- `packages/domain/src/validate/`: `rule-meta.ts` (mức, bằng chứng, nguồn; ngưỡng lấy lại từ hằng số rules đã có, không chép số), `data-rules.ts` (V01, V02, V03, V11, V13), `load-rules.ts` (V04, V05, V06, V07, V14, V15), `schedule-rules.ts` (V08, V09, V10, V12), `validate-plan.ts` (`validatePlan` + `isApprovable`), fixtures `.ts`, test đủ 15 mã × (đạt, vi phạm) + ca biên.
- Property test: mọi plan T14 sinh từ snapshot ngẫu nhiên qua mọi quy tắc Chặn (readiness đủ). Nếu bắt được lỗi bộ sinh: sửa `packages/domain/src/plan/*`, tăng `ENGINE_VERSION` (Penn cho phép).
- Spec §7: thêm cột Mức và Bằng chứng, định nghĩa V01, chính sách V13, race là mốc nặng cho V07, định nghĩa bài nặng.

| Mã | Kiểm gì | Ngưỡng · nguồn | Mức |
|---|---|---|---|
| V01 | Mọi mục dữ liệu bắt buộc `ok` | §1.1, §0.3 | Chặn |
| V02 | Mốc test dùng được, hoặc tuần 1 có `benchmark_test`; PAR-Q+ dương thì chỉ chạy E | §2.2, §1.1 | Chặn |
| V03 | Mốc km = TB 4 tuần cuối | §4, §4.1 | Chặn |
| V04 | `10·(kₙ+kₙ₋₁) < 13·(kₙ₋₂+kₙ₋₃)` mọi cửa sổ (số nguyên), cửa sổ đầu lấy mốc V03 | §4.1, §7 · Nielsen 2014 | Chặn |
| V05 | Thời gian E ≥ 75% mỗi tuần | §4 · Stöggl & Sperlich 2015 | Chặn |
| V06 | ≤ 3 bài nặng mỗi tuần lịch | §4 | Chặn |
| V07 | Bài nặng cách nhau ≥ 2 ngày lịch (48 giờ), race tính là nặng | §4, §4.1 | Chặn |
| V08 | Gym chân không cùng ngày / 1 ngày trước bài nặng; không gym chân 7 ngày trước race | §4 | Chặn |
| V09 | Taper đúng số ngày theo cự ly, km taper giảm 41–60% so với mốc | §4, §4.1 · Bosquet 2007 | Chặn |
| V10 | Ngày tập thuộc availability, thời lượng ≤ maxMinutes | §4 | Chặn |
| V11 | Dải pace/HR đúng bằng giá trị tính lại từ VDOT/zone | §2.1, §4.1 | Chặn |
| V12 | `PROGRESS` ≤ trần §3.4 | §3.4 | Chặn |
| V13 | Sinh lại từ snapshot ra đúng plan, `engineVersion` khớp (lệch → `ENGINE_VERSION_CHANGED`) | §0, §7 | Chặn |
| V14 | Mỗi buổi: mét T ≤ 10%, I ≤ 8% km tuần | §4.1, §7 · Daniels | Chặn |
| V15 | `trace` đủ trường bắt buộc §10 | §10 | Chặn |

Bài nặng (V06/V07): có segment T, I, test, M hoặc HM, hoặc chạy dài > 90 phút; strides không tính.

## Lượt 2: worker + web + e2e

- `GET /api/plan-check/draft` (cần phiên): `ENV=test` dùng nguồn giả, production trả 409 `plan_inputs_unavailable` tới T11.
- `features/plans`: `PlanCheckScreen`, `RuleRow`, `rule-text.ts` (chuỗi VN từ số), `WorkoutWhy` (`<details>` đọc `trace`), route `/plans/check`. Nút Duyệt ở thanh dính đáy, khoá kèm lý do; bật thì chưa gọi API (T26 lưu/kích hoạt).
- `e2e/plan-check.spec.ts` (iphone-14-pro-max + desktop, axe, đóng băng 17/12/2026).

## Mặc định Penn đã duyệt

1. V01, V02, V11–V15: Chặn.
2. V01 trước T11: contract `RequiredDataItem {code, status: ok|missing|expired}`; không có danh sách thì không đạt ("chưa kiểm được dữ liệu").
3. V13 lệch `engine_version`: không đạt, mã `ENGINE_VERSION_CHANGED`.
4. V07: race là mốc nặng.
5. Bài nặng như trên; validator tự tính.
6. Hai mục Cảnh báo §4 không có mã V: chưa làm ở T16.
7. Thẻ ACWR: bỏ, để T27.
8. Nút Duyệt như trên.
9. `WorkoutWhy` làm ở T16; gắn vào màn plan/sửa bài ở T26.
10. Nguồn giả khi `ENV=test`, production 409; vào màn bằng `/plans/check`.
11. Hai lượt, một PR; lượt 2 chờ Penn duyệt kết quả lượt 1.

## Không làm theo màn mẫu

"pace nới 5–10 s/km" (trái T14 Q7), "≤ 0,5% với Crazy mode" cho plan thường, "engine v1.4.0" (dùng `ENGINE_VERSION`).
