# T25 · Hôm nay và mức sẵn sàng

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | readiness, web |
| Phụ thuộc | T11, T18, T20 |
| Nhãn | `science` |
| Màn hình mẫu | [`MToday`](../../design/screens/MToday.html), [`Main`](../../design/screens/Main.html) |
| Spec | spec §5 |

## Mục tiêu
Màn mở app: sẵn sàng, bài hôm nay, tuần này, việc cần làm.

## Phạm vi
- Điểm sẵn sàng (quy tắc app, ghi rõ) từ ngủ, HRV so với nền, nhịp tim nghỉ, Body Battery
- Đề xuất đổi bài theo HRV/đau (spec §5) qua luồng đề xuất
- Hero bài hôm nay, biểu đồ tuần, nhắc check-in

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Khớp canvas `MToday` và `Main`
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- E2E 2 profile; unit test điểm sẵn sàng

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

- 2026-12-18 · Plan do AI lập, Penn cho tự duyệt mọi plan khi làm qua đêm. Nhánh dựng trên T27 (dùng chung module `insights`).
- Đổi phạm vi (AI): không làm điểm sẵn sàng 0–100 vì spec chưa có công thức hay trọng số (§11.3 còn tránh điểm tổng); Body Battery chưa có trong dữ liệu; đề xuất đổi bài theo HRV cần công thức SWC chưa có trong §5. Tách sang T65 chờ Penn chốt. Đề xuất theo đau đã có ở T22.
- Đã làm: API `GET /api/insights/today` và phần đầu màn Hôm nay:
  - Bài hôm nay từ plan đang áp dụng (tên, km, phút, nhãn "Bài nặng"), dòng ngày và tuần N/M của plan.
  - Tín hiệu hồi phục: giấc ngủ, HRV đêm, tim nghỉ của hôm nay so với TB 7 ngày trước (quy tắc app: cần ≥ 4 ngày đo, như màn Chỉ số). Không phán "thấp/cao".
  - Tuần này (thứ Hai tới Chủ nhật): km đã chạy so với kế hoạch theo ngày, số buổi; biểu đồ có bảng ẩn cho trình đọc màn hình.
  - Nhắc check-in dùng lại `PendingCheckins` của T22.
- Chưa có nút "Đổi lịch tuần" trên màn này: T19 (#53) chưa merge.

- Review:
  - security-reviewer: ĐẠT, 1 Low (thiếu test cô lập user cho `/api/insights/today`), đã thêm test.
  - science-checker: LỆCH SPEC vì dùng 3 quy tắc app spec chưa có, không mâu thuẫn spec. Đã gắn nhãn "Quy tắc app" cho thẻ "Tín hiệu hồi phục". Cần Penn duyệt rồi ghi vào spec (§5 hoặc mục riêng):
    1. So tín hiệu với TB 7 ngày trước hôm nay (không tính hôm nay), cần ≥ 4 ngày đo. Màn Chỉ số (T27) lại tính TB 7 ngày có hôm nay: nên chốt một định nghĩa.
    2. "Buổi đã chạy" trong tổng kết tuần = có buổi chạy cùng ngày với bài, không xét loại bài hay thời lượng như §11.1.
    3. Cửa sổ nền và hệ số SWC cho HRV (đã đưa vào T65).
- 2026-12-18 · Penn duyệt cả 3 quy tắc app trên, giữ như đang làm: TB 7 ngày trước hôm nay (không tính hôm nay), cần ≥ 4 ngày đo, "đã chạy" = có buổi chạy cùng ngày với bài.
- 2026-12-18 · Penn cho ghi 3 quy tắc vào spec §5 và đổi màn Chỉ số cho khớp: TB 7/28 ngày tính các ngày trước hôm nay.
