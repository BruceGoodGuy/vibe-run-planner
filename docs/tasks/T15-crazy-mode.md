# T15 · Crazy mode

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain, plans |
| Phụ thuộc | T14 |
| Nhãn | `science` |
| Màn hình mẫu | [`MCrazySetup`](../../design/screens/MCrazySetup.html), [`MCrazyTest`](../../design/screens/MCrazyTest.html), [`MCrazyGoal`](../../design/screens/MCrazyGoal.html), [`MCrazyPlan`](../../design/screens/MCrazyPlan.html) |
| Spec | spec §3–4, canvas Crazy mode |

## Mục tiêu
Plan 7–42 ngày: xếp test, tính mục tiêu, lập lịch từng ngày.

## Phạm vi
- Phân nhánh theo số ngày (<7, 7–42, >42) và luật Full marathon
- Xếp ngày test pace, điều kiện hợp lệ; dùng lại test cũ nếu hợp lệ
- Lập lịch theo ví dụ trên canvas; 4 màn `MCrazy*`

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Ví dụ HM 10/01/2027 trên canvas tái tạo đúng km tuần 44/38/24 và các buổi chính
  - Đổi tiêu chí (Penn duyệt 2026-12-10, mặc định 1): tái tạo đúng cấu trúc ví dụ canvas (test 19/12, các khối, taper 10 ngày từ 31/12, các buổi chính), số theo spec. Đạt qua golden `crazy-22`.
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Golden fixture cho Crazy 7, 22, 42 ngày
- E2E luồng 4 màn trên iPhone

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Penn duyệt ngày 2026-12-10

- Plan: [T15/plan.md](T15/plan.md). Penn: "duyệt", đồng ý mọi mặc định (10 câu), cho sửa spec (§4.2 mới, §8 21 → 22 ngày) và tăng `ENGINE_VERSION` 7 → 8.
- Đổi tiêu chí nghiệm thu (mặc định 1): "tái tạo đúng cấu trúc ví dụ canvas, số theo spec" thay cho km tuần 44/38/24, vì ví dụ canvas trái §4.1 và V09.
- Làm sau T16 lượt 1. Hai lượt, một PR; lượt 2 chờ Penn duyệt kết quả lượt 1.

### Lượt 1 (Codex, 2026-12-10)

- `aecbf80` tách lõi xếp lịch dùng chung. Chạy lại các test T14 và property test T16. So sánh JSON v7 trên 72 đầu vào trước và sau khi tách, trùng từng byte.
- `a957677` thêm đầu vào Crazy và DTO preview Zod. `56add31` triển khai phân nhánh, test và hồi phục, taper, mục tiêu, Full về đích và truy vết. Tăng engine lên v8. Viết test trước khi triển khai. Validator T16 kiểm nhánh chỉ E của V02, phần taper còn lại của V09, trần tiến bộ của V12 và tái sinh đúng lựa chọn ở V13. Property test chạy 1.200 đầu vào thuộc năm nhóm mốc và PAR-Q+.
- `a9105fe` thêm ba golden 7/22/42 ngày, so kết quả hai lần sinh từng byte. `b6169e8` và `a63378a` giữ bài pace HM cuối taper và kiểm đúng vùng tập ngày 05/01. Ca canvas HM test 5K ngày 19/12, chạy hồi phục 20/12, T ngày 22/12, chạy dài 27/12, I ba lượt 29/12, taper từ 31/12 và race 10/01. Quãng đường, pace và mục tiêu do engine tính theo spec.
- `pnpm check` xanh, 898 ca kiểm thử và 4 ca golden đạt, 1 ca skip sẵn. `pnpm test:e2e` xanh, 188 ca đạt và 4 ca skip sẵn trên iPhone 14 Pro Max và desktop.
- Điểm cần soát khi áp spec. V09 dùng độ dài taper còn lại tính từ ngày tạo và giữ ngưỡng giảm 41–60%. Buổi dài taper của ca HM vào Chủ nhật 03/01 theo ngày chạy dài cố định. Nếu kết quả test về sau ngày chạy, nguồn snapshot truyền `completedTestDate` trùng ngày mốc để goal dùng đúng mốc thời gian. Trường này thuộc snapshot nội bộ, lựa chọn người dùng vẫn là `benchmarkChoice`.
- Bàn giao Claude áp nguyên văn §4.2 và đổi §8 theo [spec-patch.md](T15/spec-patch.md), chạy security-reviewer và science-checker rồi báo Penn duyệt lượt 1. Worker, web và e2e riêng của Crazy thuộc lượt 2.


### Penn duyệt sau soát khoa học lượt 1 (2026-12-10)

Science-checker: LỆCH SPEC nhẹ (một chỗ). Penn "đồng ý cả 4", Codex chạy effort medium:

1. Bỏ trần 90 phút cho chạy dài taper Crazy (`allocateTaper(..., !crazy)`): Crazy dùng cùng trần HM 150 / marathon 180 phút như plan thường.
2. Thêm mã lý do khi tiến bộ = 0 vì chỉ còn taper hoặc mốc gắn cờ thiếu ngủ/gym chân (đổi contract, không đổi schema DB); ghi vào §4.2.
3. Giữ nguyên: còn 1–2 ngày tăng tải trước taper vẫn được +0,5% (§3.4 chỉ giới hạn theo ngày).
4. Sửa lời §4.2 cho khớp code: bỏ cả tuần kết thúc trước hoặc trong khối test và hồi phục.

Claude tự làm thêm: test PROGRESS = 0 cho cờ thiếu ngủ, gym chân, nhánh chỉ taper.

Việc phát sinh (ngoài T15, có từ T14): `allocate` áp trần chạy dài 30% cả ở tuần taper, chặt hơn §4 ("trừ tuần taper"); ví dụ golden crazy-22 ngày 03/01 chạy dài 4.514 m. Cần task riêng.

### Sửa lượt 1 (Codex, 2026-12-10)

- Crazy dùng cùng trần chạy dài taper với plan thường. Golden Crazy giữ nguyên vì các ca có bài dài dưới 90 phút. JSON của 84 hồ sơ plan thường trùng từng byte khi đối chiếu trước và sau. Engine giữ v8.
- Trace `PROGRESS` ghi lý do bằng 0 cho cờ thiếu ngủ, gym chân hoặc lịch chỉ còn taper. Khi cả hai điều kiện cùng đúng, ưu tiên lý do chỉ còn taper. Test kiểm V12, 1–2 ngày tăng tải và mốc V09 bỏ tuần kết thúc đúng ngày hồi phục.

### Lượt 2 (Codex, 2026-12-10)

- Penn xác nhận đã duyệt lượt 2 ngày 2026-12-10. Preview POST dùng phiên, kiểm Origin, rate limit và Zod strict. Production trả 409 cho tới T11. Nguồn tổng hợp chỉ bật trong môi trường test.
- Tách hàm xét mốc của domain để Worker xác định mặc định Test lại trước khi sinh lịch. Cách này xử lý mốc có cờ khi thiếu tham chiếu nhịp tim mà không cần sinh thử lịch Dùng lại. Engine giữ v8, bốn golden giữ nguyên.
- Bốn màn lấy số từ DTO và kiểm V01–V15 trên bản Crazy. Khi mới xếp lịch test, màn Test và Mục tiêu hiện trạng thái chờ kết quả. Biểu đồ tuần dùng cột nét đứt của thư viện UI cho km kế hoạch. Pace từng km và AI thuộc T20/T24 và T23. Nút duyệt báo chờ T26 để lưu và T18 để đẩy lên đồng hồ.
- Soát bảo mật đạt, Semgrep trên mã lượt 2 không có phát hiện. Soát khoa học đối chiếu ngưỡng test, diễn giải mục tiêu và golden. Soát giao diện bằng WebKit 430 × 932 và Chromium 1280 × 900, kèm kiểm focus bàn phím.
- `pnpm check` đạt 917 ca và 4 golden, 1 ca skip sẵn. `pnpm test:e2e` đạt 198 ca, gồm 10 ca Crazy trên iPhone 14 Pro Max và desktop với axe, 4 ca skip sẵn.

### Sửa sau review cuối (Codex, 2026-12-10)

- Sửa tương phản hàng race, phân biệt giới hạn dừng với thời lượng dự kiến, bổ sung tiêu đề tuần cấp 3 và focus cho nút lịch Chromium.
- Preview trả `benchmark: null` khi thiếu mốc và trả hai lỗi 409 riêng cho thiếu tham chiếu nhịp tim hoặc thiếu ngày chạy. Đối chiếu 84 hồ sơ plan thường trùng từng byte. Engine giữ v8.
- Nút quay lại màn nhập race là “Hôm nay” thay cho “‹ Tất cả plan” vì chưa có trang Tất cả plan (T26).
- `pnpm check` đạt 985 ca và 4 golden, 1 ca skip sẵn. `pnpm test:e2e` đạt 198 ca trên iPhone 14 Pro Max và desktop, 4 ca skip sẵn.

### Sửa lỗi property V09 (Codex, 2026-12-10)

- Ca HM 26 ngày tái hiện 38,18% vì bộ sinh còn tính tuần trước test vào mốc taper. Loại tuần đó khỏi mốc, dùng mức nền nếu chưa có tuần hợp lệ và giữ đường lui dùng lại mốc hoặc chỉ E khi lịch chờ test không khả thi. Ca hồi quy đạt đúng 40%.
- Ca T14 tương ứng qua V09. So sánh 84 hồ sơ T14 trước và sau cho JSON trùng từng byte. Bốn golden Crazy giữ nguyên, engine v8.
- `pnpm check` đạt 988 ca và 4 golden trong bản sao Git chỉ chứa file theo dõi. Property Crazy và validator cùng đạt 100 vòng với seed ngẫu nhiên.

### Hoàn tất (Claude, 2026-12-10)

- Kết quả cuối: `pnpm check` 988 ca + 4 golden xanh; property Crazy 60/60 lần xanh sau sửa V09; `pnpm test:e2e` 197 đạt, 1 đỏ chập chờn ở `e2e/pwa.spec.ts:327` (nút "Thử lại" bị gỡ khỏi DOM khi bấm, không liên quan T15; chạy riêng 5/5 xanh).
- Reviewer: security-reviewer ĐẠT (không Phải sửa); code-reviewer không Phải sửa; ui-reviewer 1 Phải sửa (tương phản hàng race) đã sửa; science-checker lượt cuối ĐÚNG SPEC. Đã thêm chú thích lý do đổi mã lỗi ở `schedule-weeks.ts` theo Nên sửa của science-checker.
- Nút quay lại màn nhập race là "Hôm nay" thay cho "‹ Tất cả plan" vì chưa có trang Tất cả plan (T26).
- Việc phát sinh:
  - T49 (mới): chặn file biến local lọt vào bản build.
  - T17: gộp refactor `scheduleWeeks` nhận object và validator dùng discriminated union (Penn duyệt 2026-12-10).
  - Test PWA `pwa.spec.ts:327` chập chờn, cần task nhỏ làm ổn định.
  - Chạy dài tuần taper bị trần 30% (có từ T14), chặt hơn §4.
  - Penn đồng ý 2026-12-10: đã ghi vào §4.2 "Mốc và test" rằng xếp test làm taper không đạt mức giảm 41–60% thì coi như không đủ chỗ cho test (code đã làm vậy).
