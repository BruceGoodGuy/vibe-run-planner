# T75 · Chạy dài không ngắn hơn chạy nhẹ khi plan chưa có pace

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | domain/plan (schedule-weeks), web/features/plans, insights |
| Phụ thuộc | T14 |
| Nhãn | science |
| Màn hình mẫu | — |
| Spec | §3 mục "Buổi E chưa có pace" (dòng §212) |

## Mục tiêu
Penn (2026-12-18), xem tuần một của plan chưa có pace: "Chạy dài 4km còn chạy nhẹ 9km? Trong 45 phút?".

Plan chưa có pace không có sức chứa theo phút để chặn buổi E. Trần 30% km tuần giữ chạy dài ở 4,08 km, phần còn lại dồn hết vào buổi chạy nhẹ.

## Phạm vi
- Engine: khi chưa có pace, chạy dài lấy ít nhất phần chia đều của các buổi trong tuần (không tính buổi test), và không bị co lại theo trần 30%. Mọi buổi E vì thế không dài hơn chạy dài về km. Km tuần giữ nguyên, nên mức tăng 10% của các tuần sau không bị kéo xuống. Tăng `ENGINE_VERSION` lên 10 và sinh lại golden.
- Spec §212: ghi rõ luật trên và lý do. Với hai hoặc ba buổi mỗi tuần, trần 30% và luật "E không dài hơn chạy dài" không thể cùng đạt.
- Giao diện: bài chưa có pace ghi "Tối đa N phút hoặc X km" (lịch plan, xem trước plan, Hôm nay) thay cho "4,08 km · 45:00". Chi tiết bài ghi "Thời gian tối đa", "Quãng đường tối đa".

## Ngoài phạm vi
- Plan đã lưu giữ nguyên. Muốn dùng cách chia mới thì huỷ plan và tạo lại.

## Tiêu chí nghiệm thu
- [x] Unit test: lịch 2 và 3 buổi mỗi tuần, chưa có pace, không buổi E nào dài hơn chạy dài và km tuần một giữ ít nhất 90% mục tiêu. Test đỏ trên engine cũ.
- [x] Golden cập nhật, `pnpm check` xanh.
- [x] science-checker PASS.

## Ghi chú
- 2026-12-18: Penn duyệt sửa engine và spec §212 ("Duyệt").
- Khác đề xuất ban đầu (bỏ phần km dư): bỏ km sẽ làm mốc tăng 10% của tuần sau thấp đi, km tuần co dần qua từng tuần. Vì vậy chọn giữ km tuần và cho chạy dài dài ra.
- science-checker: PASS; thêm ngoại lệ vào bảng §5 (dòng "Chạy dài") cho khớp §212. security-reviewer: PASS, không có phát hiện.
