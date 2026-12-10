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
- [ ] Cùng snapshot ra cùng plan từng byte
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
