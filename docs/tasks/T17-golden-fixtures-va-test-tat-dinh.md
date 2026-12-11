# T17 · Golden fixtures và test tất định

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | test-fixtures |
| Phụ thuộc | T15, T16 |
| Nhãn | `science` |
| Màn hình mẫu | — |
| Spec | spec §8 |

## Mục tiêu
Khoá hành vi engine bằng 12 hồ sơ mẫu và test property.

## Phạm vi
- 12 hồ sơ theo spec §8 kèm plan kỳ vọng (JSON)
- `pnpm test:golden`; lệnh cập nhật fixture có xác nhận
- fast-check: mọi plan sinh ra qua V01–V15; chạy 2 lần so khớp từng byte
- Đổi phạm vi (Penn duyệt ngày 2026-12-10, gộp từ review T15): refactor engine không đổi hành vi.
  - `scheduleWeeks` (`packages/domain/src/plan/schedule-weeks.ts`) nhận một object có tên trường thay cho 8 tham số theo vị trí (`pace` và `hr` cùng nullable, dễ truyền nhầm).
  - `validatePlan` nhận discriminated union `{ kind: 'crazy' | 'standard', plan, snapshot }`, bỏ khoảng 9 chỗ rẽ nhánh bằng `'branch' in plan` / `'benchmarkChoice' in snapshot` trong `validate-plan.ts`; cập nhật service ở worker.
  - Điều kiện: golden Crazy và plan thường trùng từng byte, `ENGINE_VERSION` giữ nguyên. `science-checker` chỉ xác nhận output không đổi.

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Đổi engine mà không tăng `ENGINE_VERSION` thì test đỏ
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Như phạm vi

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Plan đã duyệt (Penn, 2026-12-11)
Penn duyệt plan và cả 6 gợi ý; Codex code, Claude review PR. Không thư viện mới; cho phép thêm `@run-planner/domain`, `@run-planner/contracts` (`workspace:*`) vào `packages/test-fixtures` (đổi lockfile).

- **12 hồ sơ** ở `packages/test-fixtures/src/profiles/*.ts` (có kiểu, parse bằng `PlanPreparationSnapshotSchema`/`CrazyPlanSnapshotSchema`), danh sách `GOLDEN_PROFILES: { id, kind: 'standard' | 'crazy', snapshot }[]`:
  - S1 người mới (10K, ~12 km/tuần, không mốc → test 3K, §4.1); S2 30 km/tuần (10K, 70 ngày, mốc còn hạn, HRmax); S3 60 km/tuần (HM 12 tuần, LTHR, gym chân); S4 chấn thương = PAR-Q+ dương → `easy_only`; S5 marathon chạy dài nhất ≥ 24 km (§3.2), 16 tuần; S6 marathon thiếu chạy dài (< 24 km); S7 5K mốc quá hạn (43 ngày, §1.1) → test 5K.
  - C1–C4: chuyển nguyên `packages/domain/src/plan/fixtures/crazy-{7,22,42}.ts` (crazy7, crazy22BeforeTest, crazy22, crazy42); C5 Crazy marathon finish-only (`CRAZY_MARATHON_FINISH_ONLY`, §4.2).
  - Số đầu vào là dữ liệu test neo vào ngưỡng spec; plan kỳ vọng do engine v8 sinh ra trước khi refactor, không gõ tay.
- **Golden JSON có version** (thay vitest snapshot, xoá `.snap` và `generate-crazy-plan.golden.test.ts`; bài kiểm HM 10/01/2027 chuyển sang test mới): `src/golden/render.ts` → `JSON.stringify({ engineVersion, id, plan, check }, null, 2) + '\n'`; `src/golden/expected/<id>.json`; `src/golden/compare.ts` hàm thuần `goldenVerdict({ storedVersion, engineVersion, storedText, freshText })` → `'match' | 'needs_version_bump' | 'needs_update'` (stored > engine cũng đỏ). `src/engine.golden.test.ts`: render 2 lần so byte, so file, `check.approvable`, không quy tắc Chặn nào fail, parse contracts. Đổi output giữ v8 → đỏ "Engine đổi output mà chưa tăng ENGINE_VERSION". `compare.test.ts` chứng minh tiêu chí nghiệm thu.
- **`pnpm golden:update`** (`scripts/golden-update.mjs` + test project `scripts`, dùng `scripts/harness/git-env.mjs` nếu gọi tiến trình con): chạy project golden với `GOLDEN_OUT=<thư mục tạm>`, liệt kê hồ sơ đổi, từ chối (exit ≠ 0) khi đổi mà version chưa tăng, hỏi `y/N`; không TTY thì bắt buộc `--yes`, thiếu thì exit 1.
- Bỏ `--passWithNoTests` khỏi `test:golden`.
- **Refactor không đổi output** (golden trùng từng byte, `ENGINE_VERSION` giữ 8): `scheduleWeeks(params: ScheduleWeeksParams)`; `validatePlan(input: PlanUnderCheck, readiness)` với union `{ kind: 'standard', plan: StandardPlan, snapshot: PlanPreparationSnapshot } | { kind: 'crazy', plan: CrazyPlan, snapshot: CrazyPlanSnapshot }`, bỏ các chỗ `'branch' in plan` / `'benchmarkChoice' in snapshot`; sửa `apps/app/src/worker/modules/engine/service.ts` và `crazy-service.ts`.
- **Property**: thêm so byte khi chạy 2 lần cho Crazy và `validatePlan` vào property test sẵn có.
- **dependency-cruiser**: luật `domain-tests-restricted` (test domain chỉ import domain, contracts, test-fixtures, vitest, fast-check — Penn cho phép thêm contracts và fast-check), sửa comment `domain-is-pure`; test chứng minh test domain import `db` làm depcruise đỏ.
- Docs: `docs/TESTING.md` (golden:update), `docs/ARCHITECTURE.md` (test-fixtures phụ thuộc domain/contracts).
- Commit theo thứ tự: fixture+golden → `scheduleWeeks` → `validatePlan`+service → depcruise.

### Chuyển từ T01 (2026-12-06, Penn duyệt)
- Siết `.dependency-cruiser.cjs`: hiện luật `domain-is-pure` bỏ qua mọi file test, nên `packages/domain/**/*.test.ts` import `db`/`adapters` vẫn qua. Thêm luật riêng cho test của domain: chỉ được import chính `domain`, `vitest` và `@run-planner/test-fixtures`. Sửa luôn comment "luật tất định cho test do ESLint lo" (sai: ESLint bỏ qua `*.test.ts` của domain). Có test chứng minh: một file test domain import `db` làm `pnpm check` đỏ.

### Bàn giao Codex ngày 2026-12-11

- Chạy bộ golden Crazy cũ trước khi chuyển dữ liệu. Ba snapshot khớp và ca HM trước/sau test đạt. Trong cùng lượt chạy, so từng byte bốn đầu vào và bốn plan Crazy giữa vị trí cũ và mới, rồi chuyển toàn bộ assertion lịch HM sang `crazy-schedule.test.ts`.
- Sinh 12 JSON ở commit `774c33b` khi engine vẫn là v8. Cả 12 khớp từng byte sau từng lượt refactor `3af3a13` và `1de527b`. File lớn nhất là `s6.json` (284.590 byte).
- S5 và S6 dùng cùng đầu vào marathon, với chạy dài 24 km và 23,9 km ở hai phía ngưỡng. C5 dùng cửa sổ 35 ngày và chạy dài 23,9 km. Cả hai hồ sơ marathon Crazy thiếu nền đều có `CRAZY_MARATHON_FINISH_ONLY`.
- Test xác nhận lệnh cập nhật từ chối thay đổi cùng phiên bản, từ chối phiên bản lùi, và đòi `--yes` ngoài TTY kể cả khi không có thay đổi (`72c1e92`). Test depcruise dùng reporter mặc định như `pnpm deps:check` để kiểm mã thoát 1 khi test domain import DB, kể cả khi terminal bật màu (`50d7543`, `054601e`).
- E2E desktop đạt 101 ca, 1 skip có sẵn. Profile `iphone-14-pro-max` chạy riêng đạt 101 ca (gồm 2 ca thiết lập đăng nhập), 3 skip có sẵn. Lượt đầu trên ổ C có lỗi `ENOSPC` và timeout Crazy. Lượt 3 worker trên ổ K qua hai ca đó, còn ca banner cập nhật PWA (`pwa.spec.ts:379`) chập chờn trên WebKit. Lượt iPhone cuối dùng ổ K và 2 worker, qua cả ca banner.
- Sau soát code, lệnh cập nhật kiểm lại toàn bộ nội dung gốc sau xác nhận, khóa một lượt ghi và thay từng JSON bằng đổi tên tệp tạm trên cùng ổ (`9460f18`). Hai test hồi quy kiểm file đổi trong lúc chờ và hai lượt ghi chồng nhau. Code reviewer và security-reviewer đã soát lại bản sửa.
- Science-checker xác nhận 12 golden trùng byte qua hai refactor, v8, ba plan Crazy khớp snapshot cũ và ca lịch HM đạt. Security-reviewer báo 0 phát hiện trong diff T17.
- `pnpm check` đạt 1.032 ca unit/integration/scripts và 12 golden, 1 skip có sẵn. Kiểm harness, lint, phụ thuộc và build đều xanh.
- `./scripts/security-scan.sh` xanh. Gitleaks và Semgrep không báo phát hiện, OSV không báo vấn đề ngoài mục loại trừ T08 có sẵn. E2E bảo mật desktop đạt 53 ca gồm thiết lập đăng nhập.
- Bàn giao các commit local cho Claude soát, push và mở PR nháp. T17 giữ `doing` theo phạm vi Penn giao.

### Review của Claude (2026-12-11)
- `science-checker` ĐẠT: 12 golden trùng byte qua hai refactor; c1/c3/c4 trùng byte với `.snap` cũ (`.snap` chỉ có 3 mục, c2 vẫn được kiểm qua ca HM 10/01/2027); 12 hồ sơ nằm đúng hai phía ngưỡng spec. `ENGINE_VERSION` giữ 8.
- `security-reviewer` ĐẠT, 2 mục Low. Đã sửa: `golden:update` chỉ nhận file `^[a-z0-9-]+\.json$`. Bỏ qua: `GOLDEN_OUT` từ env (công cụ dev, ghi với cờ `wx`).
- Thêm test: thư mục `expected/` không được có JSON mồ côi (hồ sơ bị bỏ thì phải xoá JSON).
- Giữ thư mục `.golden-update` cố định làm khoá chống hai lượt cập nhật song song; bị ngắt giữa chừng thì xoá tay.
- `pnpm check`: 1.033 ca + 13 golden. E2E theo kết quả Codex (101 ca mỗi profile).
