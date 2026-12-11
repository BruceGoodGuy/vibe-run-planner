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

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Thiếu 1 mục bắt buộc thì nút lập plan bị khoá và ghi rõ mục thiếu
- [x] Mục quá hạn hiện "Cần cập nhật"
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test hàm tính trạng thái (domain)
- E2E màn Dữ liệu lập plan trên iPhone

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Việc chuyển từ T12 (2026-12-08)
- Hồ sơ cần `measuredHrMax` và `lthr` (tuỳ chọn, đo được, không dùng 220 − tuổi) cho `hrZones`; có LTHR thì dùng Friel.
- Zod schema cho `BenchmarkCandidate`/`Performance` ở tầng route; domain throw `RangeError` với dữ liệu hỏng.

### Plan đã duyệt (Penn duyệt 2026-12-11)
Codex lập plan và code, Claude review. Chia 3 lượt, mỗi lượt Claude review trước khi sang lượt sau:
1. **contracts + domain**: `packages/contracts/src/profile.ts` (Zod hồ sơ, form, nguồn, trạng thái mục), `PerformanceSchema`; `packages/domain/src/profile/readiness.ts`: hàm thuần `evaluatePlanReadiness(facts, { now, today })` trả trạng thái từng mục `ok | missing | expired` kèm nguồn, ngày đo, hạn, cách bổ sung, và quyết định `blocked | ready | benchmark_pending | easy_only`. Đồng bộ V01 (`packages/domain/src/validate/`) xét theo nhánh. Chạy lại golden fixtures.
2. **repo + API**: `training-repo` đọc/ghi `profile_items` theo khoá có kiểu (Zod khi đọc); module worker `profile` (ports, service, routes): `GET /api/profile/plan-data`, `PATCH /api/profile` (Zod, giới hạn body). Route sinh nháp thường và Crazy áp cổng, thiếu thì `409` kèm mục thiếu. Integration test D1 local + đồng hồ giả, cô lập chủ dữ liệu.
3. **UI + e2e**: `MPlanData`, form (race, lịch rảnh, gym, đau, chấn thương, PAR-Q+), `MOnboarding`; e2e iPhone + desktop + axe.

12 mục bắt buộc (spec §1.1): race (cự ly, ngày, giờ, leo dốc); km/tuần 12 tuần; số buổi/tuần; dài nhất 4 tuần (ba mục Garmin: sync trong 48 giờ); mốc ≥ 3 km hợp lệ §2.2, ≤ 6 tuần; HRmax đo được (12 tháng, bài hết sức) hoặc LTHR; nhịp tim nghỉ (7 ngày); lịch rảnh; gym; đau hiện tại (hỏi lại mỗi lượt); chấn thương 6 tháng (hỏi lại mỗi lượt); PAR-Q+ (12 tháng). Nhiệt xuất phát nằm ngoài bộ đếm. Không bắt buộc theo §1.2. Không migration, không thư viện mới.

### Câu hỏi và trả lời (2026-12-11, Penn duyệt theo đề xuất)
1. Cổng theo nhánh: mốc thiếu/quá hạn thì khoá "Lập plan đầy đủ", vẫn cho "Xếp buổi test" (§4.1–4.2) khi các mục khác đủ. PAR-Q+ có "Có" thì chỉ "Lập plan chạy nhẹ" (E), miễn mốc và HRmax/LTHR, khuyên hỏi bác sĩ, chấm E bằng HR đo được hoặc RPE 2–3/10. **Duyệt.**
2. HRmax/mốc khi dữ liệu T09/T22 thiếu bằng chứng: cho Penn tự xác nhận một activity đã lưu là bài hết sức (ghi nguồn "Penn xác nhận"). LTHR dùng hạn 12 tháng như HRmax. **Duyệt.**
3. PAR-Q+ bản 2023, hiện 7 câu chung. Đau nhập đủ thang 0–10 theo vị trí, hỏi lại mỗi lượt; T11 chỉ ghi nhận, quy tắc bỏ bài nặng từ 3/10 để luồng điều chỉnh §5. **Duyệt.**
4. `MOnboarding` giữ bố cục mẫu, bước kết nối hiện trạng thái intervals.icu thật; chưa có nguồn dự báo/khí hậu thì hiện cách bổ sung. **Duyệt.**
5. Dự báo nhiệt quá hạn hiện "Cần cập nhật" nhưng **không chặn**, xử lý như chưa có dự báo (`RACE_FORECAST_UNKNOWN`, `HEAT_NOT_APPLIED`, §1.1 và §3.5). **Duyệt.**

### Lượt 1 (Codex)
- Hạn tính đến hết ngày mốc với dữ liệu theo ngày lịch. Hạn 12 tháng theo ngày kỷ niệm, ghim 29/2 vào ngày cuối tháng 2 năm sau. Garmin dùng đúng 48 giờ kể từ lần đồng bộ. Dự báo trong 10 ngày cuối dùng đúng 24 giờ kể từ lần cập nhật. Nhiệt phải khớp ngày và giờ xuất phát, khi thiếu/quá hạn thì DTO trả `raceTemperatureC: null` để tầng API bỏ nhiệt khỏi snapshot.
- HRmax lấy peak cao nhất còn hạn trong bài có RPE đạt ngưỡng hoặc Penn xác nhận đúng activity, không dùng peak đang xét để tự chứng minh hết sức. Mốc xét thêm khả năng tra VDOT với thời gian thật. Khi cần đối chiếu nhịp tim nửa sau, chỉ dùng HRmax đã qua cổng hồ sơ. LTHR còn hạn được ưu tiên khi chọn vùng HR.
- DTO hồ sơ trả riêng 12 mục. V01 nhận `requiredItems` từ DTO và xuất mã nhóm cũ trong `PlanCheck` để các bên đang dùng tiếp tục đọc được. Lượt 2 phải truyền danh sách chi tiết để V01 kiểm nhịp tim nghỉ riêng với HRmax/LTHR. Đau và chấn thương gắn với `attemptId` của lượt lập plan.

### Lượt 2 (Codex)
- Client tạo UUID v4 mới khi bắt đầu mỗi lượt lập plan. Dùng cùng query `attemptId` cho đọc hồ sơ, PATCH và các lần xem nháp trong lượt đó. PATCH đau hoặc chấn thương cần mã này. Mở lượt khác hoặc đọc không kèm mã làm xác nhận đang lưu thành `expired`. Mã chỉ dùng để liên kết lần xác nhận với lượt nháp trong phạm vi chủ dữ liệu đã đăng nhập.
- Form lưu theo khoá có kiểu trong `profile_items`, ngày xác nhận lấy từ Clock theo `Asia/Ho_Chi_Minh`. JSON hỏng trên một khoá được coi như thiếu riêng mục đó. Đổi ngày, giờ, cự ly hoặc tổng leo dốc xoá nhiệt của race trước trong cùng batch. Xác nhận hết sức lưu riêng theo ID activity chạy của chủ dữ liệu.
- Km và số buổi lấy từ 12 tuần lịch đã kết thúc, thứ Hai đến Chủ nhật. Chạy dài xét 28 ngày lịch tính cả hôm nay. Repo dùng checkpoint mới nhất của Garmin hoặc intervals.icu vì T09 nhập dữ liệu Garmin qua nguồn này. T09 hiện có cửa sổ đồng bộ đầu tiên theo 84 ngày lùi từ thời điểm chạy, có thể bắt đầu sau đầu tuần lịch xa nhất khi đồng bộ lần đầu.
- Mốc đã chọn và LTHR đọc từ khoá `benchmark` và `lthr`. T09 chưa ghi chứng cứ GPS hoặc cự ly đo chuẩn để tự chọn mốc. Xác nhận của Penn bổ sung bằng chứng gắng sức cho mốc đã lưu cùng activity và cho HRmax khi activity có số đo.
- Hai route nháp gọi cổng profile trong Worker và truyền 12 mục chi tiết cho V01. `benchmark_pending` dùng `benchmark: null`. `easy_only` dùng `parQPositive: true` và bỏ mốc để generator chỉ xếp E. Crazy giữ giới hạn hiện có về cửa sổ test và có thể chỉ xếp E khi quá sát race. Ngày và cự ly Crazy phải khớp race đã lưu để dùng đúng giờ xuất phát, độ dốc và nhiệt. Nguồn fixture trong `ENV=test` phục vụ e2e cũ.

### Lượt 3 (Codex)
- Sau khi tạo passkey, app mở thiết lập bốn bước. Bước Garmin đọc checkpoint intervals.icu từ API đồng bộ và hướng dẫn cấu hình nguồn. Khi chưa có nhiệt, app hướng dẫn tra theo địa điểm và giờ xuất phát.
- Màn dữ liệu hiển thị trạng thái, nguồn, hạn và cách bổ sung theo DTO. Một UUID v4 trong bộ nhớ dùng chung cho đọc, lưu và xem nháp. Từ Hôm nay, mở lại màn dữ liệu tạo lượt mới. Crazy dùng lại lượt đó khi nhận yêu cầu bổ sung hồ sơ và đọc race đã lưu trước khi thử lại nháp.
- Sửa chặn UI xác nhận buổi chạy hết sức. Repo tra mã nội bộ hoặc mã hoạt động intervals.icu đã đồng bộ, giới hạn theo chủ và hoạt động chạy đã diễn ra. Xác nhận vẫn lưu theo mã nội bộ để khớp dữ liệu đo. Test D1 kiểm cả hai mã và cô lập chủ.
- So với mẫu, trạng thái intervals.icu thay ô nhập khoá Garmin. Màn dữ liệu hiện số liệu thật có trong DTO và xác nhận đau theo từng vị trí trên thang 0–10. Bảy câu PAR-Q+ được diễn giải theo [biểu mẫu 2023](https://eparmedx.com/wp-content/uploads/2022/12/ParQ-Plus-Jan-2023-Image-File.pdf).

### Sửa sau review

- Trong `ENV=test`, route nháp dùng nguồn fixture. Integration test D1 là nơi kiểm cổng 409 thật.
- Đồng bộ lần đầu T09 chỉ lùi 84 ngày. Tuần cũ nhất có thể thiếu ngày, và phép tìm HRmax 12 tháng chỉ xét dữ liệu đã đồng bộ. Hai giới hạn này để task sau xử lý.
- Số đêm HRV hiện được đếm trên toàn bộ dữ liệu đã đồng bộ. HRV là mục không bắt buộc.

### Kết quả review (Claude, 2026-12-11)
- `security-reviewer`: ĐẠT, không có mục phải sửa. Đã thêm giới hạn 20 mục cho vị trí đau và chấn thương.
- `code-reviewer`: 4 mục phải sửa về hiển thị (PAR-Q+ viết thường, ngày năm 2 chữ số, mục không bắt buộc hiện đỏ, cự ly 21,098 km) đã sửa. Đã làm thêm: điền sẵn form đã lưu, import qua `index.ts` của feature, gộp vi phạm V01 trùng nhóm.
- `science-checker`: lỗi code (xác nhận của Penn đè bằng chứng ngược chiều) đã sửa. Xác nhận chỉ dùng khi không có RPE và không tính được tỉ lệ HR nửa sau. Golden 13/13.
- **Chờ Penn:** spec chưa ghi các quyết định đã duyệt. Đề xuất sửa `docs/plan-engine-spec.md`: (1) §2.2 thêm "Penn xác nhận activity đã lưu là bài hết sức khi thiếu RPE và HR" làm bằng chứng (Quy tắc app), cân nhắc tăng `ENGINE_VERSION`; (2) §1.1 ghi LTHR hạn 12 tháng; (3) §7 V01: dự báo nhiệt thiếu hoặc quá hạn đều không chặn, V01 miễn mốc ở nhánh `benchmark_pending`/`easy_only` và miễn HRmax/LTHR khi PAR-Q+ dương; (4) §1.1 "cập nhật mỗi ngày" nghĩa là hạn 24 giờ. Tiêu chí `science-checker` chỉ tick sau khi spec được sửa.
- **Penn duyệt sửa spec (2026-12-11):** đã sửa §1.1 (LTHR 12 tháng, hạn dự báo 24 giờ), §2.2 (xác nhận của Penn khi thiếu RPE và HR), §7 V01 (nhiệt không chặn, xét theo nhánh). Tăng `ENGINE_VERSION` 8 → 9; golden chỉ đổi số phiên bản.
