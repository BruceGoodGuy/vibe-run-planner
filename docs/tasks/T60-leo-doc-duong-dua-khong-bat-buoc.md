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
- [ ] Bỏ trống tổng leo dốc vẫn lưu được race và lập được plan.
- [ ] Plan cũ có số leo dốc vẫn đọc và tái lập được (V13).
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit contracts: race có và không có `elevationGainM`.
- E2E trên iPhone: tạo plan khi để trống ô leo dốc.

## Ghi chú
_Agent điền khi làm._

### Penn duyệt tạo task ngày 2026-12-17

Đã kiểm (2026-12-17): engine chỉ hiển thị tổng leo dốc của race (`PlanWizardScreen`, `PlanDataScreen`), không dùng để tính số nào. Vì vậy đổi sang không bắt buộc không ảnh hưởng plan. Có một rủi ro: nó có trong hash hồ sơ (`plan-profile-repo`), nên cần kiểm plan cũ vẫn khớp hash.
