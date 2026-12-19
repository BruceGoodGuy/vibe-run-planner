# Kiểm định plan theo khoa học (T32, 2026-12-19)

Bản dựng engine: `ENGINE_VERSION` 10. Người làm: Claude, sau đó subagent `science-checker` kiểm độc lập.

## Cách làm

Dựng sáu hồ sơ bằng engine thật, ngày gốc 2026-12-21. In từng tuần: km, tỉ lệ chạy dài, số bài nặng, phân bố vùng. Sau đó so với spec và với tài liệu khoa học.

| Hồ sơ | Cự ly | Buổi/tuần | Km nền | Pace | Số tuần |
|---|---|---|---|---|---|
| A, giống Penn | 10K | 2 | 14 | chưa có | 12 |
| B, mới chạy | 5K | 3 | 15 | 5K 30:00 | 8 |
| C | 10K | 5 | 40 | 5K 21:05 | 10 |
| D | HM | 4 | 35 | 10K 50:00 | 12 |
| E | Marathon | 5 | 50 | HM 1:45 | 16 |
| F | HM | 3 | 20 | chưa có | 12 |

Golden fixture chạy hai lần đều 13/13, mỗi hồ sơ cho văn bản giống hệt nhau, nên engine tất định. Unit test domain 621/621 qua.

## Điểm đạt

| Nguyên tắc | Nguồn | Kết quả |
|---|---|---|
| Phần lớn thời gian ở cường độ thấp | Seiler 2010, phân bố 80/20 | E chiếm 86–100% thời gian mọi tuần |
| Tăng km từ từ | Nielsen 2014, Buist 2008 | Tối đa +10%/tuần; tổng hai tuần dưới 1,30 lần (V04) |
| Tuần hồi phục | Thực hành chu kỳ hoá | Cứ tuần thứ tư giảm 25% |
| Taper giảm khối lượng, giữ cường độ | Bosquet 2007 | 1–2 tuần, giảm 40–52%, vẫn có bài chất lượng |
| Bài nặng cách nhau ít nhất 48 giờ | Daniels | Đạt mọi hồ sơ |
| Bài đặc thù cự ly ở cao điểm | Daniels, Pfitzinger | HM có pace HM, marathon có pace M ở cao điểm |

## Vấn đề phát hiện

| # | Vấn đề | Ví dụ | Mức |
|---|---|---|---|
| 1 | Plan có pace: chạy dài ngắn hơn buổi E | B mọi tuần: E 5,3 km, chạy dài 4,5 km. D tuần 11 và F tuần 11 (tuần lẫn taper): E 11,1 km, chạy dài 6,0 km; buổi E có trần 54 phút nên con số km không chạy được | Nên sửa |
| 2 | Plan chưa có pace: chạy dài bằng km E nhưng trần phút khác (60 và 90 phút), nên ngoài thực tế chạy dài không dài hơn | A tuần 2: hai buổi đều 7,7 km | Nên sửa |
| 3 | Chạy dài tuần đầu vượt xa buổi dài nhất gần đây | A tuần 1: chạy dài 11 km trong khi buổi dài nhất 4 tuần qua là 8 km (+37,5%); tuần 2 lại tụt về 7,7 km | **Nên sửa trước khi dùng plan mới** |
| 4 | Plan 10K và 5K thiếu bài I | C: chạy dài quá 90 phút tính là bài nặng, cùng bài T là đủ trần 2 bài, nên I chỉ xuất hiện lần đầu trong taper. B: tuần 3 buổi chỉ xếp T | Nên sửa |
| 5 | Km tăng quá nhiều so với mức nền trong một block | C 40 lên 68,8 km (+72%); E 50 lên 80,4 km. Từng tuần vẫn đúng luật 10% | Nên sửa |
| 6 | Marathon: chạy dài đỉnh chưa đạt mức sức bền cần có | E: buổi dài nhất trong plan 24,1 km, thấp hơn buổi dài nhất gần đây (26 km), vì trần 30% km tuần chặn trước trần 180 phút | Nên sửa cùng #1 |

Plan chưa có pace (A, F) toàn bài E trong bản dựng ban đầu. Điều này đúng spec: chưa có pace thì không xếp bài theo vùng.

### Cơ sở khoa học cho từng đề xuất

1. **Chạy dài phải là buổi dài nhất.** Daniels coi 25–30% km tuần là trần cho chạy dài, không phải mức buộc chạy dài ngắn hơn buổi khác. Với 2–3 buổi mỗi tuần, phần chia đều đã là 33–50%. Đề xuất: dùng luật của T75 cho cả plan có pace: chạy dài lấy max(30%, phần chia đều), và không buổi E nào dài hơn chạy dài, kể cả tuần lẫn taper.
2. **Chia km theo trần phút** khi chưa có pace: tỉ lệ 60:90 thì buổi dài nhận 60% km. Phải đi kèm đề xuất 3.
3. **Trần từng buổi theo buổi dài nhất gần đây.** Frandsen, Nielsen và cộng sự (BJSM 2025) theo dõi khoảng 5.200 người chạy. Một buổi dài hơn buổi dài nhất 30 ngày trước quá 10% làm tăng rủi ro chấn thương; rủi ro tăng thêm khi vượt nhiều hơn. Số liệu này trích theo trí nhớ, cần đối chiếu nguyên văn bài báo trước khi ghi vào spec. Đề xuất: mỗi buổi tối đa 1,10 × max(buổi dài nhất 4 tuần, buổi dài nhất đã xếp trước đó). Phần km thừa thì bỏ, để tuần đó thấp hơn mục tiêu.
4. **Bài I cho 5K/10K.** Theo Daniels, I là cường độ đặc thù cho 5K và 10K. Bosquet 2007 cho thấy taper nên giữ kích thích cũ, không đưa kích thích mới vào. Seiler ủng hộ 2 bài nặng mỗi tuần, nên không giải bằng cách tăng lên 3 bài. Đề xuất: với 5K/10K ở xây dựng và cao điểm, chạy dài tối đa 90 phút để không thành bài nặng, xen kẽ T và I theo tuần. Taper chỉ dùng vùng đã có trong hai tuần trước đó.
5. **Trần đỉnh khối lượng.** Bằng chứng cho luật 10% yếu (Buist 2008), và chưa có nghiên cứu nào về trần cho cả block. Đề xuất theo thực hành của Daniels: chỉ tăng sau mỗi tuần hồi phục; mỗi lần tăng tối đa 1,6 km × số buổi mỗi tuần; đỉnh tối đa khoảng 1,4 lần mức nền cho 5K/10K. Đây là quy tắc của app, không có bằng chứng trực tiếp.

## Lệch spec

`science-checker` thấy một chỗ lệch rõ: ở tuần lẫn taper, phần tuần thường không có slot chạy dài, nên E nhận hết ngân sách (vấn đề 1, hồ sơ D và F tuần 11). Spec chưa có mã V nào bắt lỗi này.

## Việc tiếp theo

Mọi đề xuất trên đều sửa `docs/plan-engine-spec.md`, tăng `ENGINE_VERSION` và sinh lại golden, nên cần Penn duyệt riêng. Penn duyệt ngày 2026-12-19; T76 đã sửa cả sáu vấn đề ở `ENGINE_VERSION` 11, kết quả trong file task T76. Plan Penn đang dùng không tự đổi: sau khi T76 merge, huỷ plan rồi tạo lại.
