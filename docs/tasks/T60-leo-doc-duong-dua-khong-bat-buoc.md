# T60 · Tổng leo dốc của đường đua không bắt buộc

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | profile, plans |
| Phụ thuộc | T11, T56 |
| Nhãn | — |
| Màn hình mẫu | — (form race trong `MPlanData`) |
| Spec | spec §1.1 (bảng Race) |

## Mục tiêu
Khi tạo plan, người dùng không phải lúc nào cũng biết tổng leo dốc (m) của đường đua. Mục này đổi thành không bắt buộc và dễ hiểu hơn.

## Phạm vi
- Ô "Tổng leo dốc" trong form race thành không bắt buộc, kèm gợi ý: "Xem mục Elevation gain trên trang giải. Không rõ thì để trống."
- Thêm lựa chọn nhanh thay cho con số: Đường phẳng / Có dốc / Không rõ. Chỉ để hiển thị và ghi nhận, không đổi số của engine (xem Ghi chú).
- Hiển thị "Chưa rõ" ở màn Dữ liệu lập plan và bước xem lại của màn tạo plan khi để trống.
- Sửa schema Zod của race (`packages/contracts/src/profile.ts`): `elevationGainM` thành optional/nullable.
- Sửa spec §1.1 (cần Penn duyệt): tổng leo dốc chuyển từ "Bắt buộc" sang "Không bắt buộc".

## Ngoài phạm vi
- Leo dốc của **mốc thành tích** (spec §2.2, chặn mốc khi leo từ 30 m mỗi 5 km): giữ nguyên. Mốc lấy từ buổi chạy đã đồng bộ nên thường đã có số.
- Hiệu chỉnh pace theo độ dốc đường đua: engine hiện không dùng số này.

## Tiêu chí nghiệm thu
- [x] Bỏ trống tổng leo dốc vẫn lưu được race và lập được plan.
- [x] Plan cũ có số leo dốc vẫn đọc và tái lập được (V13).
- [x] `pnpm check` xanh; e2e profile xanh ở máy (Chromium), toàn bộ e2e chờ CI
- [x] Qua `security-reviewer` (PASS)

## Test bắt buộc
- Unit contracts: race có và không có `elevationGainM`.
- E2E trên iPhone: tạo plan khi để trống ô leo dốc.

## Ghi chú
_Agent điền khi làm._

### Penn duyệt tạo task ngày 2026-12-17

Đã kiểm (2026-12-17): engine chỉ hiển thị tổng leo dốc của race (`PlanWizardScreen`, `PlanDataScreen`), không dùng để tính số nào. Vì vậy đổi sang không bắt buộc không ảnh hưởng plan. Có một rủi ro: nó có trong hash hồ sơ (`plan-profile-repo`), nên cần kiểm plan cũ vẫn khớp hash.

### Penn duyệt lượt 1 ngày 2026-12-17

Penn cho phép làm tuần tự các task, tự push nhánh `task/*` và mở PR, chỉ hỏi khi thật cần. Phạm vi T60 (gồm sửa spec §1.1 từ "bắt buộc" sang "không bắt buộc") đã được Penn duyệt khi duyệt tạo task, nên làm luôn theo file task.

### Kết quả

- Contracts: `elevationGainM` của race thành không bắt buộc; thêm `course` (`flat` / `hilly` / `unknown`, chỉ hiển thị). Race cũ có số vẫn đọc được. Không cần migration vì race lưu dạng JSON trong `profile_items`.
- `plan-profile-repo`: bỏ tổng leo dốc khỏi phép so race cũ. Nhiệt độ race chỉ phụ thuộc ngày, giờ và cự ly, nên thêm, sửa hay bỏ số mét không làm mất nhiệt đã lưu.
- `elevationGainM` là optional, không nhận `null` (chủ ý): bỏ trống thì không gửi trường.
- Form race: nhóm chip "Độ dốc đường đua" (mặc định Không rõ) và ô "Tổng leo dốc (m)" không bắt buộc, có gợi ý. Bỏ trống thì không gửi trường.
- Màn Dữ liệu lập plan và bước xem lại: số mét nếu có, nếu không thì "Đường phẳng", "Có dốc" hoặc "Leo dốc chưa rõ".
- Engine không đổi: số leo dốc của race không vào phép tính nào (V13 không bị ảnh hưởng). Hash đầu vào engine (`inputsHash`) chỉ gồm mốc và race của mục tiêu (cự ly, ngày), không gồm leo dốc của race.
- Test: unit contracts (4), test route profile (race không leo dốc giữ nhiệt), e2e profile (lưu race bỏ trống leo dốc rồi lập plan; hiển thị "Có dốc").
- `e2e/plans.spec.ts:586` đỏ cả trên `main` và CI, không do T60: tách sang T61.
