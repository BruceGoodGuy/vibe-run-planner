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
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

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
