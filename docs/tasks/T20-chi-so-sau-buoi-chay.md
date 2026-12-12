# T20 · Chỉ số sau buổi chạy

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | domain, analysis |
| Phụ thuộc | T10, T12 |
| Nhãn | `science` |
| Màn hình mẫu | [`MWorkout`](../../design/screens/MWorkout.html) |
| Spec | spec §11.2 |

## Mục tiêu
Tính đủ bộ chỉ số có công thức cho mỗi buổi chạy.

## Phạm vi
- session-RPE, thời gian ở từng vùng, trôi nhịp tim (chạy đều > 40 phút), quy đổi nhiệt, so với chính mình 8 tuần (cần ≥ 4 buổi), luật "chưa kết luận"
- Mỗi chỉ số trả kèm công thức, đầu vào, nguồn, mức bằng chứng

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
Đổi phạm vi (Claude duyệt thay Penn ngày 2026-12-12): Ví dụ Test 5K dùng thời gian đo 21:18 và cờ `HOT` theo spec §2.2, §3.3 thay cho 20:53 trên canvas.

- [ ] Ví dụ Test 5K 15/12 trên canvas ra đúng 405, 20:53, 172 so với 176
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test từng công thức

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Claude duyệt thay Penn ngày 2026-12-12 (Penn uỷ quyền)

1. Tải 405 lấy từ đúng 45 phút. Test 5K giữ 21:18 và cờ `HOT`. Bỏ phép quy đổi nhiệt 2%.
2. Dùng timer toàn buổi, giữ giây lẻ. Thiếu timer FIT thì lấy `durationS` và ghi rõ thời gian do nguồn đồng bộ cung cấp. Drift và vùng HR tính khi có dữ liệu, không đặt ngưỡng độ phủ. Trả số giây quan sát và thiếu (từng nửa với drift), gắn `HR_COVERAGE_PARTIAL` khi thiếu. Nửa nào thiếu toàn bộ HR hoặc thiếu quãng đường thì trả `insufficient_data`.
3. Drift dùng `q = tốc độ / HRtb` và `100 × (1 − q₂/q₁)`. Số dương biểu thị hiệu suất giảm. M/T chồng lấn, ngoài vùng và thiếu HR là ba nhóm riêng. Tổng các nhóm bằng timer.
4. Truyền pace đích, lấy cả hai biên ±5 s/km. HR của mỗi buổi là trung bình km split theo trọng số quãng đường. Cần ít nhất 4 buổi trong 56 ngày trước ngày của buổi, mỗi buổi một giá trị. Dùng độ lệch chuẩn mẫu (n−1). Nếu |Δ| < s thì chưa kết luận. Chỉ làm tròn khi hiển thị.
5. Lịch sử lấy từ snapshot `ActivityMetricsV1` của các buổi trước, với km split tối giản gồm `distanceM`, `durationS`, `avgHr`. Không cần đọc bảng lap cho phép so sánh này. Không lưu chuỗi record thô hay GPS.

#### Để Penn xem lại

- 20:53 trên canvas trái spec §3.3. Test dùng thời gian đo 21:18.
- Drift dùng tốc độ/HR. Spec §11.2 ghi “pace/nhịp tim”.
- HR trung bình của buổi dùng trọng số quãng đường. Bốn split 1 km của canvas cho 171,5 bpm, hiển thị 172 bpm.
- M/T chồng lấn là nhóm riêng để mỗi giây chỉ được tính một lần.

#### Triển khai và kiểm tra

- Split, vùng HR và drift dùng cùng trục timer. Timestamp record có độ phân giải một giây nên giữ quãng đường đo ở cùng giây cuối của timer lẻ, đồng thời cắt HR và cadence tại timer. Nếu FIT có timer đo nhưng thời gian pause không giải thích được chênh lệch với elapsed, trả `unreliable_timer` sau khi tính dung sai theo số khoảng pause. Đây là kiểm tra trục thời gian.
- Khi refresh thiếu FIT, giữ chỉ số đã đo nếu thời lượng, loại buổi và tham chiếu còn phù hợp. Khi dùng thời lượng nguồn đồng bộ đã thay đổi, tính lại theo thời lượng mới.
- `pnpm check` xanh (1.199 test đạt, 1 skip có sẵn, 13 golden khớp). Security review đạt. Science review khớp spec theo các quyết định T20. Claude review diff và chạy e2e: lần đầu 1 ca PWA chập chờn (banner cập nhật, chạy lặp 8/8 đạt), chạy lại toàn bộ 226 đạt, 4 skip có sẵn.
- Tiêu chí ví dụ canvas để mở: 405 và 172/176 đạt, 20:53 bỏ theo dòng Đổi phạm vi, chờ Penn xác nhận.

#### Việc để lại

- Nối giải mã FIT vào cron khi có Workers Paid.
- Nhiệt độ buổi đã chạy chưa có nguồn đồng bộ.
