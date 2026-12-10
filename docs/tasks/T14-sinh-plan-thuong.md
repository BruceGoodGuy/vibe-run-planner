# T14 · Sinh plan thường

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain, engine |
| Phụ thuộc | T12, T13 |
| Nhãn | `science` |
| Màn hình mẫu | [`MPlanWizard`](../../design/screens/MPlanWizard.html), [`MPlan`](../../design/screens/MPlan.html) |
| Spec | spec §4, §10 |

## Mục tiêu
Từ hồ sơ + race ra plan theo tuần, đúng mọi quy tắc cấu trúc.

## Phạm vi
- Chia giai đoạn theo số tuần; km tuần từ mốc trung bình 4 tuần; tuần hồi phục
- Xếp bài theo ngày rảnh, gym chân, khoảng cách bài nặng
- Mỗi buổi có `purpose` và `trace` (spec §10)
- Taper theo cự ly

## Ngoài phạm vi
- Crazy mode (T15)

## Tiêu chí nghiệm thu
- [ ] Mọi plan sinh ra qua V01–V15 (sau T16)
- [x] Cùng snapshot ra cùng plan từng byte
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test từng bước
- Golden fixtures (T17)

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt lượt 1 ngày 2026-12-10

- Plan: `docs/tasks/T14/plan.md` (Codex lập 2026-12-09). Penn: "Tôi đồng ý hết các đề xuất".
- Bắt đầu sau khi PR #18 (T33) merge; merge `main` vào nhánh này trước khi code. T13 đã merge (PR #13).
- Q1: trần tiến bộ plan thường giữ 0 s kèm `PROGRESS_RULE_PENDING` cho tới khi Penn duyệt bảng theo cự ly. Không đoán số.
- Q2: trình bảng giai đoạn, mẫu bài và taper theo cự ly và số tuần cho Penn duyệt (lượt 2) trước khi code phần đó. Taper mặc định: đầu ngắn của dải, giảm 50% so với tuần thường gần nhất, race tính riêng.
- Q3: dùng tuần lịch địa phương, tuần cụt xác định rõ, giữ biên tăng đã duyệt. Lịch không đủ chỗ thì giảm bài nặng hoặc trả lý do có cấu trúc.
- Q4: mốc quá hạn thì xếp buổi test theo V02. PAR-Q+ dương thì chỉ plan nhẹ. Chưa bật nới pace ngày nóng khi hệ số chưa được duyệt.
- Q5: lõi domain và wrapper nguồn giả. Dữ liệu thật và màn hình ở T11/T26; tiêu chí tích hợp chốt ở T16/T17.
- Thêm (science-checker khi soát T33): Penn duyệt bỏ điều kiện "nhiệt dự báo không quá 28°C" của mức Tham vọng ở spec §3.5, vì Mục tiêu đã cộng giây theo nhiệt; giữ thì ngày nóng bị phạt hai lần. Luật 3: Penn cho phép sửa spec §3.5, `goal.ts`, test liên quan và tăng `ENGINE_VERSION`. Làm trong commit riêng và qua science-checker.

### Kết quả phạm vi lượt 1

- Có snapshot chuẩn hoá và SHA-256 trong use-case nội bộ dùng nguồn giả. Phần chuẩn bị ra cùng byte với cùng snapshot, lấy km trung bình 4 tuần đã hoàn tất từ lịch sử 12 tuần, lấy VDOT/vùng tập/mục tiêu từ T12/T13 và giữ 0 giây với `PROGRESS_RULE_PENDING` cho plan thường.
- Lịch chuẩn bị dùng tuần thứ Hai đến Chủ nhật, đánh dấu tuần cụt và loại ngày race khỏi các slot tập. Lịch thiếu ngày phù hợp trả mã lỗi. Mốc hết hạn trả yêu cầu test V02; PAR-Q+ dương chỉ chuẩn bị pace E và khuyến nghị hỏi bác sĩ, đồng thời chặn yêu cầu test hết sức.
- Worker liên kết package nội bộ `@run-planner/domain`. Cổng đủ dữ liệu V01 phụ thuộc T11/T16. Tiêu chí toàn bộ plan qua V01–V15 và golden fixtures theo T16/T17.
- Khi nối T11, nguồn mốc cung cấp HRmax đo được đúng thời điểm của buổi chạy cho `benchmark.measuredHrMax` để V02 xét được mốc thiếu RPE.
- `pnpm check` đạt 671 test, gồm 13 ca T14. E2E đạt 125 ca trên hai profile, với một ca thêm passkey chỉ chạy trên Chromium theo cấu hình hiện hữu. Soát bảo mật đạt và soát khoa học khớp spec trong phần chuẩn bị. `pnpm test:golden` chạy hai lượt, chưa có fixture của T17.
- `scripts/security-scan.sh` đạt. Gitleaks và Semgrep sạch, OSV không có phát hiện ngoài ngoại lệ esbuild đã ghi ở T08, E2E bảo mật đạt 50 ca. Gitleaks kiểm riêng phần staged cũng sạch.
- CHỜ PENN: Duyệt lượt 2 bảng giai đoạn và mẫu bài (gồm buổi test V02) theo cự ly và số tuần, cách tính tăng km qua tuần cụt/hồi phục, lịch gym và taper đầu ngắn giảm 50% với race tính riêng.
- CHỜ PENN: Chốt bảng trần tiến bộ theo cự ly và hệ số nới pace khi tập nóng để áp dụng §3.4 và §4.
- CHỜ PENN: Mở phiên Codex với `RUN_PLANNER_ALLOW_PROTECTED=1` để áp dụng thay đổi §3.5 đã duyệt cùng code, test và phiên bản engine trong một commit. Hook chặn ghi spec trong phiên hiện tại.

### Penn duyệt lượt 2 ngày 2026-12-10

- Penn: "Đồng ý mặc định" cho toàn bộ bảng dưới (Claude soạn từ báo cáo science-checker và code-reviewer của PR #22). Mục 6 lấy phương án chính: 0,5% mỗi tuần chất lượng, trần chung 2%.
- Mọi số trong bảng là **Quy tắc app** (chưa có nghiên cứu trực tiếp) trừ khi ghi nguồn; nhãn bằng chứng phải hiện đúng như vậy.
- Luật 3: Penn cho phép sửa `docs/plan-engine-spec.md` để ghi các quyết định ở mục 15 và 18, sửa contract `packages/contracts/src/plan.ts` (thêm `longRunWeekday`, ngày gym, `forecastTemperatureC` tuỳ chọn) và tăng `ENGINE_VERSION`. Không cài thư viện mới, không sửa schema DB, không sửa harness.
- Mở khoá: docs/plan-engine-spec.md
- Ba mục CHỜ PENN ở trên đã được trả lời bằng bảng này.


#### A. Cấu trúc plan

| # | Câu hỏi | Spec nói | Đề xuất mặc định |
|---|---|---|---|
| 1 | Giai đoạn theo cự ly × số tuần | Không có bảng | Bỏ taper ra trước (mục 2). Số tuần còn lại chia: Nền 40%, Xây dựng 40%, Cao điểm 20% (làm tròn xuống, dư cộng vào Nền, mỗi giai đoạn ≥ 1 tuần). Số tuần tối thiểu cho plan thường: 5K/10K 6 tuần, HM 8, marathon 12. Ít hơn thì gợi ý Crazy (T15). Thiếu tuần thì cắt Nền trước, giữ Cao điểm. |
| 2 | Taper | 5K/10K 7–10 ngày, HM 10–14, marathon 14–21; giảm 41–60%, giữ cường độ và số buổi (Bosquet 2007) | Đầu ngắn: 7/10/14 ngày, đếm lùi từ ngày race (không theo tuần lịch). Giảm theo bậc: 5K/10K một bậc −50%; HM và marathon hai bậc −40% rồi −60% (nửa đầu/nửa sau). Mốc là trung bình 2 tuần thường gần nhất, không tính tuần hồi phục. Race tính riêng. |
| 3 | Tuần hồi phục | 3–4 tuần thì giảm 20–30% (Cảnh báo) | Chu kỳ 4 tuần (3 tăng, 1 giảm), giảm 25%. Bỏ tuần hồi phục nếu nó rơi vào 2 tuần ngay trước taper. Tuần sau hồi phục quay lại mức của tuần trước hồi phục, chưa tăng thêm. |
| 4 | Cửa sổ tăng km V04 | Tổng tăng trong 2 tuần liên tiếp dưới 30% (Nielsen 2014, Chặn) | Công thức: (tuần n + tuần n−1) / (tuần n−2 + tuần n−3) < 1,30. Hai tuần đầu so với 2 × mốc V03. Với cách tính tổng 2 tuần, tuần quay lại sau hồi phục không vượt 30% nên không cần ngoại lệ. Bộ sinh plan tăng tối đa 10% mỗi tuần (Quy tắc app; quy tắc 10% không có bằng chứng mạnh, chỉ để thận trọng), V04 vẫn là cổng chặn. |
| 5 | Tuần cụt (tuần đầu, tuần race) | Không nói | Km mục tiêu quy đổi theo tỉ lệ ngày rảnh còn lại trong tuần. V04 dùng km quy đổi đủ tuần của tuần cụt. Km đã chạy trước `today` chưa có trong snapshot: bỏ qua ở T14, T11 bổ sung. |
| 6 | Trần tiến bộ plan thường (§3.4) | "Khoảng 0,5% mỗi tuần tập chất lượng, trần chung theo cự ly", không có số | 0,5% mỗi tuần chất lượng (tuần có đủ bài nặng theo kế hoạch, không tính tuần hồi phục và taper). Trần chung 2% cho mọi cự ly. Làm tròn xuống. **Phương án khác:** giữ 0 s như hiện tại cho tới khi có dữ liệu thật của Penn. |
| 7 | Nới pace khi tập nóng (§4 dòng Nhiệt) | Trên 28°C nới dải pace và chấm theo HR, trừ I/R; không có hệ số | Không nới pace bằng số. Plan lưu dải pace như thường. Ngày trên 28°C thì E/M/T chấm theo dải HR (pace chỉ để tham khảo), I/R vẫn chấm theo pace. Việc này thuộc điều chỉnh hằng ngày (nhiệt độ theo giờ chạy), không làm trong bộ sinh plan T14. Sửa spec §4 cho rõ. |
| 8 | Số bài nặng | Mặc định 2, tối đa 3 (Stöggl & Sperlich 2015) | Luôn 2 ở T14, chưa dùng 3. Chỉ 3 ngày chạy hoặc tuần cụt thì 1 bài nặng cộng chạy dài. Phải bớt thì bỏ bài I trước, giữ T và chạy dài. Chạy dài trên 90 phút hoặc có đoạn pace race tính là bài nặng (spec). |
| 9 | Mẫu bài theo giai đoạn | V14: T ≤ 10%, I ≤ 8% km tuần; V05 ≥ 75% thời gian E | Khởi động và hạ nhiệt tính theo vùng thật (E). Nền: E, strides, chạy dài, 1 bài T ngắn. Xây dựng: T và I. Cao điểm: 5K/10K là I và T; HM là T và đoạn pace HM; marathon là đoạn pace M và T. Độ dài từng bài lấy theo trần V14. |
| 10 | Chạy dài | ≤ 30% km tuần (trừ taper), HM ≤ 150 phút; marathon không có trần | Marathon ≤ 180 phút (Quy tắc app, ghi vào spec). Ngày chạy dài lấy từ input. **Thiếu trong schema:** thêm `longRunWeekday` vào snapshot. |
| 11 | Gym | Không tập chân trong 48 giờ trước bài nặng; dừng gym chân nặng 7 ngày trước race (Blagrove 2018) | **Thiếu trong schema:** thêm ngày gym chân và ngày gym phần trên. Gym là lịch cố định của người dùng, nên dời bài nặng sang ngày rảnh khác hợp lệ. Không có ngày nào hợp lệ thì đổi bài nặng thành E và ghi lý do. Tuần race hiện ghi chú "dừng gym chân nặng". |
| 12 | Buổi test V02 khi mốc hết hạn | Quá hạn thì xếp buổi test | Test 5K hết sức (3K nếu km trung bình dưới 20 km/tuần). Đặt ở ngày rảnh đầu tiên của tuần 1, cách bài nặng kế tiếp ≥ 48 giờ, tính là một bài nặng. Trước khi có kết quả, các buổi chấm theo HR/RPE. Có kết quả thì tạo lại plan từ snapshot mới. |

#### B. Việc sửa đi kèm (đã có hướng, cần Penn gật)

| # | Việc | Đề xuất |
|---|---|---|
| 13 | Contract dự báo nhiệt (Phải sửa, code-reviewer) | Bỏ `.unwrap()` ở `packages/contracts/src/plan.ts:26`, giữ `forecastTemperatureC` tuỳ chọn, thêm test snapshot không có dự báo. |
| 14 | PAR-Q+ dương mà chưa có mốc hoặc mốc hết hạn | Hiện code chặn hẳn. Đề xuất: vẫn ra plan nhẹ, chỉ chạy E chấm theo HR (nếu có HRmax/LTHR) hoặc RPE 2–3/10. Không xếp test, có khuyên hỏi bác sĩ. Ghi vào spec §1.1. |
| 15 | Spec §3.5 bỏ điều kiện 28°C của mức Tham vọng | Đã duyệt lượt 1. Làm commit riêng, tăng `ENGINE_VERSION`, qua science-checker. |
| 16 | Hash snapshot | Viết `canonicalJson` (sắp key) thay vì dựa vào thứ tự key của Zod. Test đảo key lồng trong `benchmark`, `race`, `heartRate`. |
| 17 | Property test | Sinh snapshot ngẫu nhiên (lịch rảnh, km 12 tuần, có/không mốc, PAR-Q), so byte sau khi đảo thứ tự. Thêm tính chất tuần nối tiếp không hở, không chồng. |
| 18 | Ghi vào spec sau khi duyệt | Bảng giai đoạn, công thức V04, trần tiến bộ, quy tắc nhiệt ngày tập, trần chạy dài marathon, PAR-Q không mốc. Luật 3: sửa `docs/plan-engine-spec.md` cần Penn cho phép (xin cùng lúc này). |
| 19 | Dọn trạng thái | Bỏ tick sớm hai tiêu chí cuối của T14. T13 trong TASKS chuyển `done`. |

### Review lượt 1 (Claude, 2026-12-10)

- [x] [Phải sửa] packages/contracts/src/plan.ts:26 · Schema bắt buộc dự báo nhiệt vì gọi `.unwrap()` · Giữ `forecastTemperatureC` tùy chọn và kiểm snapshot thiếu dự báo (`5a664b0`).

Mục này truy lại từ dòng 13 của bảng Penn duyệt lượt 2. Bản báo cáo lượt 1 không có trong thư mục báo cáo hoặc PR #22 để đối chiếu các mục khác.

### Review lượt 2 (Claude, science-checker, 2026-12-10)

Codex code xong a–e rồi hết credit lúc 12:09, trước khi tự soát. `pnpm check` 715 test xanh. Kết luận science-checker: **LỆCH SPEC**. Lõi cài đúng bảng lượt 2 (giai đoạn, taper, hồi phục, V04, tăng ≤10%, tuần cụt, trần tiến bộ, không nới pace nóng, 2 bài nặng, T/I, 75% E, chạy dài, gym, test 5K/3K, PAR-Q+ không mốc). §3.5 đã bỏ 28°C, `ENGINE_VERSION` lên 5, tất định, mỗi buổi có `purpose` và `trace`. Chưa merge.

- [x] [Phải sửa] packages/domain/src/plan/plan-calendar.ts:66-80 · Số tuần đếm cả tuần lịch cụt nên giai đoạn có thể chỉ 1 ngày (5K 42 ngày bắt đầu thứ Ba: Cao điểm chỉ 1 ngày) · Chia theo số ngày trước taper hoặc gộp phần cụt dưới 7 ngày vào giai đoạn kề; test đủ 7 ngày bắt đầu trong tuần.
- [x] [Phải sửa] packages/domain/src/plan/workouts.ts:262,269,273,279 và docs/plan-engine-spec.md:189 · Số chưa duyệt: T ở Nền tối đa nửa trần T, I 3 lượt, strides 4 lượt ≤20 giây, khởi động/hạ nhiệt `repetitions + 3` · Theo câu trả lời CHỜ PENN 1 bên dưới.
- [x] [Phải sửa] packages/domain/src/plan/workouts.ts:203-208,227 và docs/plan-engine-spec.md:191 · Số chưa duyệt của buổi test: tối đa nửa slot và 25% thời gian tuần, cận dưới theo `VDOT_MAX`, RPE 9–10 · Theo CHỜ PENN 1.
- [x] [Phải sửa] packages/domain/src/plan/workouts.ts:119-125 và docs/plan-engine-spec.md:189 · Đầu chậm pace HM lấy "VDOT − 1 điểm", hằng số tự đặt · Theo CHỜ PENN 1.
- [x] [Phải sửa] packages/domain/src/plan/workouts.ts:131 và docs/plan-engine-spec.md:192 · Ánh xạ LTHR E→Friel Z1, M→Z3, T→Z4 chưa duyệt; E→Z1 quá hẹp so với E Daniels · Theo CHỜ PENN 2.
- [x] [Nên sửa] packages/domain/src/plan/plan-calendar.ts:86,122 · PAR-Q+ dương thì km phẳng cả plan, không hồi phục; spec chưa nói · Theo CHỜ PENN 4.
- [x] [Nên sửa] packages/domain/src/plan/workouts.ts:181-183, generate-standard-plan.ts:143 · Chờ mốc/chưa có pace thì buổi E lấy trọn thời gian slot (slot 150' → E 150' cho 8 km), dài hơn chạy dài 90'; làm kiểm 75% E và trần 25% của test mất tác dụng · Theo CHỜ PENN 5.
- [x] [Nên sửa] packages/domain/src/plan/generate-standard-plan.test.ts:252-262 · Property test chưa đủ mục 17: chưa đổi có/không mốc, mốc hết hạn, PAR-Q+, gym, `maxMinutes`, luôn ≥84 ngày; chưa kiểm chạy dài ≤30% và ≤150'/180', taper 41–60%, tăng ≤10%/tuần, gym 48 giờ · Mở rộng bộ sinh và thêm các tính chất.
- [x] [Gợi ý] packages/domain/src/plan/workouts.ts:402-410 · `trace.rules` buổi taper thiếu V09, cấp tuần thiếu V04 · Thêm.
- [x] [Gợi ý] packages/contracts/src/goal.ts:113 · `RACE_TEMPERATURE_AT_MOST` không còn sinh ra · Giữ nếu cần đọc plan engine v3, ghi chú lý do.

CHỜ PENN (mỗi câu có đề xuất mặc định của Claude; trả lời "đồng ý mặc định" là đủ):
1. Các số Codex tự đặt (T ở Nền ≤ nửa trần T; I 3 lượt; strides 4 × ≤20 giây; khởi động/hạ nhiệt; buổi test ≤ nửa slot và ≤25% thời gian tuần, RPE 9–10; đầu chậm pace HM = VDOT − 1). **Mặc định:** duyệt tất cả với nhãn Quy tắc app, giữ trong spec §4.1.
2. Ánh xạ LTHR khi không có HRmax. **Mặc định:** E = Friel Z1–Z2, M = Z3, T = Z4.
3. Bài pace race ở Cao điểm HM/marathon không bao giờ xuất hiện (chạy dài >90' đã là bài nặng, trần 2 bài). **Mặc định:** đặt đoạn pace M/HM vào trong buổi chạy dài ở Cao điểm (phương án a); không tăng lên 3 bài nặng.
4. PAR-Q+ dương: km phẳng cả plan, không tuần hồi phục. **Mặc định:** giữ phẳng (thận trọng), ghi vào spec.
5. Buổi E khi chưa có pace. **Mặc định:** thời lượng buổi E không dài hơn buổi chạy dài trong tuần và không quá 60 phút.
6. Mục 1 "mỗi giai đoạn ≥ 1 tuần" nghĩa là ≥ 7 ngày trước taper. **Mặc định:** đúng như vậy, ghi vào spec.

**Penn trả lời 2026-12-10: "Đồng ý mặc định" cho cả 6 câu trên.** Codex sửa theo các mặc định này, ghi các số vào spec §4.1 với nhãn Quy tắc app.

- Commit `c1fdab7` xử lý toàn bộ các mục trên và đưa đoạn pace HM/M vào buổi chạy dài Cao điểm theo mặc định 3. Engine lên phiên bản 6.

### Soát lượt 3 (Codex, 2026-12-10)

- Code-reviewer và science-checker phát hiện taper HM/marathon có thể xếp I thay vùng pace đua. Commit `2caee54` giữ T và đoạn HM/M trong chạy dài khi lịch taper cho phép, thêm nhãn Quy tắc app cho dải suy ra và giữ cận 41–60% khi làm tròn. Tuần trộn trừ km taper trước khi xếp phần thường để giữ V04.
- Science-checker **KHỚP SPEC** tại `2caee54`. Unit T14 đạt 36 ca, gồm lịch 3–7 ngày, các trạng thái mốc, PAR-Q+, gym và thời lượng slot. Golden fixtures thuộc T17.
- Security-reviewer **ĐẠT** tại `2caee54`, không có phát hiện trong diff. Use-case vẫn là lời gọi nội bộ, đầu vào qua Zod và phép sinh lịch thuần.
- Code-reviewer xác nhận đã xử lý hồi quy taper và không còn mục Phải sửa tại `2caee54`.
- Kiểm tra cuối: `pnpm check` đạt 735 ca (1 skip sẵn có), `pnpm test:e2e` đạt 159 ca trên iPhone 14 Pro Max và desktop (3 skip sẵn có). `scripts/security-scan.sh` đạt, Gitleaks và Semgrep sạch, OSV sạch sau ngoại lệ esbuild đã ghi ở T08, E2E bảo mật đạt 50 ca.
- T14 đủ phạm vi để chuyển `review`. Tiêu chí V01–V15 để mở tới T16. Sáu mục CHỜ PENN của lượt 2 đã có quyết định.

### Review lượt 3 (Claude, science-checker, 2026-12-10)

Kết luận **KHỚP SPEC** tại `560442e` (chỉ đọc code, không chạy test). Mọi ý lượt 2 đã sửa đúng theo sáu mặc định.

- [x] [Nên sửa] packages/domain/src/plan/generate-standard-plan.test.ts:470 · Property test chỉ sinh `days` 84–130, chưa phủ plan ngắn (5K/10K 42–83 ngày, HM 56–83 ngày) · Sinh `days` theo cự ly từ `minimumWeeks × 7` trở lên (`fc.chain`).
- [x] [Nên sửa] docs/plan-engine-spec.md:181,187,188 · Ba quy tắc Codex thêm ngoài sáu mặc định · Penn đã duyệt (dưới đây); bổ sung điều cách race ≥ 48 giờ vào spec.
- [x] [Gợi ý] packages/domain/src/plan/workouts.ts:308 · Chạy dài có đoạn M/HM mang `purpose: 'long_endurance'`, trace không thấy mục đích pace đua · Thêm dấu hiệu riêng trong trace.
- [x] [Gợi ý] packages/domain/src/plan/generate-standard-plan.ts:569-581 · Trần 60 phút của buổi E chưa có pace không hiện trong trace · Thêm `evidence: 'app_rule'` hoặc mục adjustment.

**Penn duyệt 2026-12-10, nhãn Quy tắc app:** (1) taper HM/marathon vẫn giữ đoạn pace HM/M trong chạy dài; (2) làm tròn lên ở bậc 40% khi tính khối lượng taper; (3) tuần có cả phần thường và taper thì trừ km taper khỏi ngân sách cả tuần; (4) chạy dài có đoạn pace đua trong taper phải cách ngày race ≥ 48 giờ (ghi vào spec §4.1). Codex sửa các ý lượt 3.

#### Kết quả sửa và soát lại

- Commit `ae2f070` ghi bốn Quy tắc app vào §4.1. `ENGINE_VERSION` lên 7 vì trace bổ sung mục đích pace đua cho chạy dài và giới hạn thời lượng cho buổi E chưa có pace, với `evidence: 'app_rule'`.
- Property test giữ các kiểm tra cũ, dùng `fc.chain` lấy thời lượng từ 42 ngày với 5K/10K, 56 ngày với HM và 84 ngày với marathon. Ca taper kiểm dấu truy vết và khoảng cách tối thiểu 48 giờ cho mọi buổi có đoạn HM/M trong ca kiểm.
- Science-checker **KHỚP SPEC** tại `ae2f070` theo §4.1 và §10. Cả 36 ca T14 đạt. Hai lượt `pnpm test:golden` cùng trả mã 0, golden fixtures thuộc T17.
- Security-reviewer **ĐẠT** tại `ae2f070`, không có phát hiện trong checklist §3. Gitleaks và Semgrep sạch. OSV sạch sau ngoại lệ esbuild T08. E2E bảo mật đạt 50 ca. Code-reviewer không có mục Phải sửa.
- `pnpm check` đạt 735 ca (1 skip sẵn có). `pnpm test:e2e` đạt 159 ca trên iPhone 14 Pro Max và desktop (3 skip sẵn có).
- Đã hoàn tất bốn mục review lượt 3. T14 giữ `review`, tiêu chí V01–V15 còn mở tới T16.
