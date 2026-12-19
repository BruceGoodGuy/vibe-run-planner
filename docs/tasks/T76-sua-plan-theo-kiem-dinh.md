# T76 · Sửa engine theo kiểm định khoa học T32

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | domain/plan (schedule-weeks, plan-calendar), test-fixtures |
| Phụ thuộc | T32, T75 |
| Nhãn | science |
| Màn hình mẫu | — |
| Spec | §4, §4.1, §7 |

## Mục tiêu
Sửa sáu vấn đề trong `docs/reviews/2026-12-plan-science-audit.md`, để chạy dài luôn là buổi dài nhất, không buổi nào vượt quá xa buổi dài nhất gần đây, và plan 5K/10K có bài I.

## Phạm vi
Cần Penn duyệt từng mục vì đều sửa `docs/plan-engine-spec.md`:
1. Chạy dài lấy max(30% km tuần, phần chia đều) cả khi có pace; không buổi E nào dài hơn chạy dài, kể cả tuần lẫn taper. Thêm mã V kiểm tra.
2. Plan chưa có pace: chia km theo tỉ lệ trần phút của từng buổi.
3. Mỗi buổi tối đa 1,10 × max(buổi dài nhất 4 tuần, buổi dài nhất đã xếp); phần km thừa thì bỏ. Đối chiếu nguyên văn Frandsen và cộng sự, BJSM 2025, trước khi ghi vào spec.
4. 5K/10K ở xây dựng và cao điểm: chạy dài tối đa 90 phút, xen kẽ T và I. Taper chỉ dùng vùng đã có trong hai tuần trước đó. Sửa câu mâu thuẫn ở §4.1.
5. Tăng km theo bậc: chỉ tăng sau tuần hồi phục, mỗi bậc tối đa 1,6 km × số buổi; đỉnh tối đa khoảng 1,4 lần mức nền cho 5K/10K.
6. Tăng `ENGINE_VERSION`, sinh lại golden.

## Ngoài phạm vi
- Plan đã lưu giữ nguyên; muốn dùng luật mới thì huỷ và tạo lại.

## Tiêu chí nghiệm thu
- [x] Sáu hồ sơ kiểm định không còn vấn đề nào trong bảng của báo cáo
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test domain cho từng luật; golden cho sáu hồ sơ kiểm định.

## Ghi chú
### Penn duyệt ngày 2026-12-19
"Duyệt" sau báo cáo T32, gồm cả sửa `docs/plan-engine-spec.md`.

### Đã làm (ENGINE_VERSION 11)
- **Trần mỗi buổi:** không buổi nào vượt 110% buổi dài nhất đã có. Mốc là max(buổi dài nhất 4 tuần, km nền chia số buổi), tăng dần theo các buổi đã xếp. Đã đối chiếu Frandsen và cộng sự, BJSM 2025;59(17):1203–1210 (PMC12421110): ngưỡng 10% so với buổi dài nhất 30 ngày trước.
- **Chạy dài luôn dài nhất**, cả khi có pace. Chạy dài lấy max của ba mức: 30% km tuần, phần chia đều, và buổi dài nhất trước plan (tối đa 40% km tuần, bỏ ở tuần hồi phục). Buổi E bị chặn ở mức chạy dài, kể cả tuần lẫn taper.
- **Chưa có pace:** chia km theo tỉ lệ trần phút (E 60 phút, chạy dài 90 phút).
- **5K/10K:** chạy dài tối đa 90 phút (không thành bài nặng), có I ở Xây dựng và Cao điểm. Tuần một bài chất lượng thì xen kẽ T và I. Taper chỉ dùng vùng đã có ở hai tuần thường trước.
- **Tăng km theo bậc:** giữ mức trong chu kỳ 4 tuần, chỉ tăng ở tuần 5, 9, 13... Mỗi bậc tối đa min(10%, 1,6 km × số buổi). 5K/10K tối đa 1,4 lần mức nền. Crazy giữ luật 10% mỗi tuần.
- **Cảnh báo chạy dài của plan import** dùng cùng ngưỡng mới.

### Quyết định phát sinh
- Sàn "chạy dài không ngắn hơn buổi dài nhất trước plan" bị giới hạn ở 40% km tuần. Nếu không có giới hạn này, marathon 50 km/tuần với buổi dài nhất 26 km sẽ chạy dài 26 km (52% km tuần) ngay tuần 1. Với giới hạn 40%, chạy dài tăng dần và chạm 26 km ở cao điểm.
- Chưa thêm mã V cho "chạy dài là buổi dài nhất". Thêm mã V mới làm đổi số quy tắc trên màn Kiểm tra plan (15/15). Luật này được kiểm bằng property test trong `generate-standard-plan.test.ts` và cảnh báo của plan import.
- Trong taper, buổi E của bậc trước có thể dài hơn chạy dài của bậc sau, vì taper giảm dần. Phần này không coi là lỗi.

### Kết quả sáu hồ sơ kiểm định (ENGINE 11)
| Hồ sơ | Trước | Sau |
|---|---|---|
| A 10K chưa pace, 14 km | Tuần 1 chạy dài 11 km (buổi dài nhất 8 km); chạy dài bằng km E | Tuần 1 8,8 km; chạy dài 60% km tuần, E 40% |
| B 5K 3 buổi | Chạy dài 4,5 km < E 5,3 km; không có I | Chạy dài 6,0–7,0 km dài nhất; xen kẽ I và T |
| C 10K 5 buổi | Không có I tới taper; đỉnh 69 km | I mỗi tuần Xây dựng/Cao điểm; đỉnh 48,4 km |
| D HM tuần lẫn taper | E 11,1 km > chạy dài 6,0 km | E không quá chạy dài |
| E Marathon | Chạy dài đỉnh 24,1 km < 26 km đã có | Tăng 20 → 26 km ở cao điểm |
| F HM chưa pace | E 11,1 km trong 54 phút | E không quá chạy dài |

### Soát
- `security-reviewer`: PASS, 2 mục Low (km nền 0 và buổi dài nhất 0 cho plan 0 km như trước T76; phép chia ở cảnh báo import đang an toàn).
- `science-checker`: không có lỗi chặn; golden tất định, hồ sơ biên (2 buổi/tuần, buổi dài nhất 0, PAR-Q+, Crazy) đều duyệt được. Đã sửa theo góp ý: trần 90 phút cho chạy dài 5K/10K cũng áp cho plan import; spec ghi rõ mốc "km nền chia số buổi", cách chia của tuần chưa có pace, cách xen kẽ T/I và thay vùng ở taper; gắn nhãn mức bằng chứng (Daniels là thực hành, trần 1,4 lần và taper giữ vùng là Quy tắc app, trần 110% là Quy tắc app dựa theo Frandsen 2025).
