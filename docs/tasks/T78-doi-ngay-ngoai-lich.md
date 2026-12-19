# T78 · Dời bài sang ngày ngoài lịch tập

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | domain/plan (edit-plan), domain/validate (V10), contracts, worker/plans, web/plans |
| Phụ thuộc | T19 |
| Nhãn | science, ui |
| Màn hình mẫu | Đổi lịch tuần, Sửa bài |
| Spec | §7 (V10) |

## Mục tiêu
Hôm nay bận thì dời được bài sang một ngày không có trong lịch tập (ví dụ Chủ nhật), như một ngoại lệ có cảnh báo.

## Phạm vi
- Màn "Đổi lịch tuần" và chọn ngày của màn sửa bài cho chọn ngày ngoài lịch tập, ghi rõ "Ngoài lịch tập" và cảnh báo khi dời.
- V10 không chặn bài người dùng tự dời sang ngày ngoài lịch; bài đó dùng trần phút lớn nhất của lịch rảnh.
- Giữ nguyên các luật: cùng giai đoạn, chưa qua, ngày còn trống, không trùng ngày mốc, 48 giờ giữa hai bài nặng (V07).

## Ngoài phạm vi
- Không đổi lịch tập đã lưu, không đổi DB, không thêm thư viện.

## Tiêu chí nghiệm thu
- [x] Dời bài chạy nhẹ sang ngày ngoài lịch tập lưu được, có cảnh báo
- [x] Bài engine tự xếp vào ngày ngoài lịch vẫn bị V10 chặn
- [x] Dời bài nặng sát bài nặng khác vẫn bị V07 chặn
- [x] `pnpm check` và e2e liên quan xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test domain: ngày dời được, lý do từng ngày, V10 với bài đã dời và trần phút.
- Worker: dời sang ngày ngoài lịch lưu được; vi phạm V07 thì không ghi.
- E2E `plans.spec.ts`: dời sang ngày ngoài lịch tập, có cảnh báo, axe.

## Ghi chú
### Penn duyệt ngày 2026-12-19
Penn hỏi vì sao không dời bài sang Chủ nhật (ngày không có trong plan) được. Penn "Duyệt" tạo T78, rồi "Duyệt" sửa V10 trong `docs/plan-engine-spec.md` §7.

### Soát
- `security-reviewer`: PASS, 2 mục Low. Đã sửa mục chính: ngoại lệ V10 chỉ áp cho bài có ngày khác ngày engine xếp ban đầu, sửa nội dung tại chỗ không được miễn. Mục còn lại là công cụ quét chưa có ở máy, CI quét.
- `science-checker`: khớp spec, không lỗi chặn; golden tất định. Đã thêm test sửa tại chỗ và lịch rảnh rỗng, spec ghi rõ "tự dời" là ngày khác ngày engine xếp.
