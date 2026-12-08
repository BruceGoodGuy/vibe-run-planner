# T13 · Đặt mục tiêu ba mức

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain |
| Phụ thuộc | T12 |
| Nhãn | `science` |
| Màn hình mẫu | [`MCrazyGoal`](../../design/screens/MCrazyGoal.html) |
| Spec | spec §3 |

## Mục tiêu
Tính mục tiêu An toàn / Mục tiêu / Tham vọng kèm từng bước tính có thể hiện cho người dùng.

## Phạm vi
- Riegel cho ≤ HM; mô hình có km tuần cho marathon
- Hiệu chỉnh sức bền, nhiệt; trần tiến bộ
- Trả về `GoalBreakdown` gồm từng dòng (tên, giá trị, nguồn, mức bằng chứng)

## Ngoài phạm vi
- Không có xác suất đạt

## Tiêu chí nghiệm thu
- [x] Ví dụ Crazy mode trên canvas (5K 21:05 → HM) tái tạo đúng cấu trúc từng dòng, số theo quy tắc đã chốt ở spec §3 (Penn đổi tiêu chí 2026-12-08; số trên `MCrazyGoal.html` sửa ở T15)
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test các ví dụ trong spec và canvas
- Property test: mục tiêu Tham vọng ≤ Mục tiêu ≤ An toàn

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Đối chiếu canvas `MCrazyGoal` (planner, 2026-12-08)
Chỉ dòng Riegel (5K 21:05 → 1:36:59,25, làm tròn lên ra 1:37:00), pace và số ngày tái tạo được.
Sức bền +2:15, nhiệt +0:45, An toàn/Tham vọng và ngưỡng 24°C **không có nguồn**; chữ "gồm taper"
trái spec §3.4. Ép code ra đúng các số này là bịa quy tắc.

### Câu hỏi và trả lời (Penn duyệt 2026-12-08: đồng ý mọi đề xuất trừ câu 2 và 4)
1. Nhiệt ngày race: **không cộng giây**. Dòng `HEAT_NOT_APPLIED` (0 s) ghi nhiệt dự báo; ghi chú khi
   dự báo trên 28°C. Mở rộng T33 sang nhiệt ngày race.
2. Sức bền HM: **chờ dữ liệu** (Codex trích Vickers & Vertosick 2016 và nguồn khác). Chưa có thì
   đích từ HM trả lỗi chờ, không ước lượng.
3. Cự ly mốc và đích: chỉ 3K/5K/10K/15K/HM/M; hệ số Riegel sinh trước, lúc chạy không `Math.pow`.
4. Marathon: **chờ dữ liệu**; trả `MARATHON_MODEL_PENDING`, không ước lượng.
5. An toàn = Mục tiêu × 1,02; Tham vọng = Mục tiêu × 0,985 (quy tắc app, suy ngược từ canvas).
6. Bỏ ngưỡng 24°C; điều kiện Tham vọng là dự báo không quá 28°C.
7. Taper: dòng tiến bộ chỉ là "tối đa 0,5%", không cộng taper. Penn để Claude quyết phần mốc có
   cờ thiếu ngủ/gym chân: **chọn thận trọng, không cộng thêm**, chỉ ghi chú.
8. Làm tròn: quy đổi làm tròn lên tới giây; dòng hiệu chỉnh tới 5 s; An toàn/Tham vọng 30 s; pace
   làm tròn lên.
9. Trần tiến bộ: chỉ cài Crazy dưới 28 ngày (0,5%); các trường hợp khác chưa cộng tiến bộ, chốt ở T14.
10. Tăng `ENGINE_VERSION` 1 → 2.
11. Cài `fast-check` (devDependency gốc, MIT).
12. Tiêu chí nghiệm thu đổi thành tái tạo cấu trúc từng dòng, số theo quy tắc đã chốt; số trên
    `MCrazyGoal.html` sửa ở T15.

Việc kèm theo: T05 và T12 sang `done` trong TASKS (Penn kiểm deploy T05 2026-12-08: health, 401, CSP).

### Kết quả Codex cho câu 2 và 4 (Penn duyệt 2026-12-08)
Nguồn: báo cáo Codex trích Vickers & Vertosick 2016 (bài + Additional file 1), Fokkema 2020, Nikolaidis
& Knechtle 2023; Claude đối chiếu lại các câu chính trên PMC5000509.
- Câu 2 (HM): **không cộng giây sức bền**. Riegel hiệu chuẩn tốt tới HM ở người chạy giải trí; không có
  hệ số kiểm chứng để chỉnh trên Riegel. Chạy dài dưới 75% HM hoặc thiếu dữ liệu: chỉ ghi chú.
- Câu phát sinh: số mũ Riegel **1,06 → 1,07** (số mũ duy nhất đã kiểm trên người chạy giải trí; Model 1
  cũng dùng 1,07). Ví dụ canvas: quy đổi 1:38:24 thay vì 1:37:00.
- Câu 4 (marathon): **Model 1** (một cuộc đua + km tuần), hệ số nguyên văn. Quy tắc app: mốc 5K/10K/HM;
  km trung bình 4 tuần đổi ra dặm; đường đua "average". Chạy dài dưới 24 km chỉ ghi chú.

### Phát sinh khi code
- Làm tròn phần tiến bộ **xuống tới giây** thay vì 5 s (lệch câu 8): làm tròn 5 s khiến mốc chậm hơn
  1 s có thể ra mục tiêu nhanh hơn 4 s (mốc 10K 1999 s → 1994, 2000 s → 1990). Có test cho ca này;
  property test chạy 1000 lần.
- `.codex/`, `.agents/`, `AGENTS.md` thêm vào danh sách bỏ qua của ESLint/Prettier (Penn đồng ý).

### Soát (2026-12-08, ba reviewer chạy song song)
- security-reviewer: ĐẠT. Đã sửa 3 mục Low: mã cờ là enum chung, `inputs` có kiểu theo từng dòng,
  `addDays` không nhúng giá trị vào thông điệp lỗi.
- science-checker: KHỚP SPEC. Đã sửa: chú thích số mũ ở `riegel.ts`; dòng `ENDURANCE_NOT_APPLIED` đổi
  nhãn sang quy tắc app và spec §3.2 viết nhẹ lại (p = 0,3 không chứng minh đúng cho từng người);
  giới hạn đầu vào (−60…60°C, 0…1000 km/tuần, 0…500 km) ghi rõ là giới hạn kiểm dữ liệu, không phải
  ngưỡng khoa học, đặt một chỗ ở `GOAL_INPUT_LIMITS`.
- code-reviewer: đã sửa mục phải sửa và các mục nên sửa: kiểu đầu ra khai báo một lần ở contracts
  (domain dùng lại); property test parse output qua schema cả 1000 lần; module `distances.ts`;
  `BenchmarkCandidateSchema` sang `contracts/benchmark.ts`; export `paceSPerKm`, `progressCapFraction`
  cho T14/T16; test ranh 27/28 ngày; `today` theo múi giờ của từng người dùng (JSDoc).

### Việc để lại (không chặn T13)
- Golden fixtures (spec §8): chưa có; làm ở T17.
- Km tuần ngoài khoảng dữ liệu Vickers (bài chỉ công bố IQR 30–50 dặm cho marathon, không có min–max):
  chưa gắn cờ vì không có ngưỡng có nguồn. Xét lại ở T15/T14.
- Quy đổi ngược (mốc dài → đích ngắn) đang cho phép; bài chỉ kiểm chiều ngắn → dài. Hỏi Penn ở T15.
- Đích marathon không nhận mốc marathon: giao diện T15 cần câu giải thích.
- Các số trích (MSE, Fokkema) lấy từ báo cáo Codex; Claude chỉ đối chiếu trực tiếp các câu về hiệu
  chuẩn, k = 1,07 và "≥ 10 phút". Đối chiếu nguyên văn trước khi đưa lên giao diện.
