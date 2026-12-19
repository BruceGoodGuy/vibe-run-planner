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
- [ ] Sáu hồ sơ kiểm định không còn vấn đề nào trong bảng của báo cáo
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test domain cho từng luật; golden cho sáu hồ sơ kiểm định.

## Ghi chú
_Chưa duyệt. Chờ Penn duyệt sửa spec._
