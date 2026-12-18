# T59 · Chế độ lập plan cơ bản và nâng cao

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | profile, engine, plans |
| Phụ thuộc | T11, T56 |
| Nhãn | science |
| Màn hình mẫu | — (theo DESIGN.md; dựa trên `MPlanData`, `MOnboarding`) |
| Spec | spec §1.1, §1.2, §2.2, §3 |

## Mục tiêu
App sẽ mở cho người ngoài dùng, nên người mới phải lập được plan với ít dữ liệu nhất có thể. Có hai chế độ: **Cơ bản** (ít mục bắt buộc, vùng tập theo pace ước lượng) và **Nâng cao** (đủ dữ liệu như hiện tại). Người dùng chuyển từ Cơ bản sang Nâng cao bất cứ lúc nào bằng cách bổ sung dữ liệu.

## Phạm vi
- Bắt buộc ở chế độ Cơ bản:
  - cự ly và ngày đua;
  - số buổi chạy mỗi tuần và thời gian tối đa mỗi buổi;
  - km mỗi tuần hiện tại (tự khai);
  - **một** thành tích gần đây, *hoặc* pace chạy thoải mái tự ước lượng;
  - PAR-Q+ (giữ ở cả hai chế độ vì app mở cho người ngoài).
- Chế độ Nâng cao: giữ nguyên bộ dữ liệu bắt buộc hiện tại (HRmax/LTHR, mốc thành tích có bằng chứng, kết nối intervals.icu, wellness, hiệu chỉnh nhiệt).
- Vùng tập ở chế độ Cơ bản: chỉ theo pace (VDOT ước lượng), gắn nhãn "ước lượng"; không có vùng nhịp tim.
- Cổng chặn (T11) và màn Dữ liệu lập plan hiện theo chế độ đang chọn; có nút "Bổ sung để dùng Nâng cao".
- Plan lưu chế độ đã dùng trong `inputs_snapshot` để tái lập được (spec mục 0).

## Ngoài phạm vi
- Đăng ký tài khoản cho người ngoài, quyền riêng tư dữ liệu sức khoẻ, chi phí AI theo người dùng: task riêng khi chốt việc public.
- Tổng leo dốc của đường đua không bắt buộc: T60.

## Tiêu chí nghiệm thu
- [x] Người dùng mới chỉ nhập các mục Cơ bản là lập được plan; plan qua V01–V15.
- [x] Vùng tập Cơ bản gắn nhãn "ước lượng" và có trace nguồn số (spec §0).
- [x] Bổ sung đủ dữ liệu thì chuyển sang Nâng cao, plan mới dùng HR và mốc có bằng chứng.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit domain: VDOT ước lượng từ pace thoải mái; cổng chặn theo từng chế độ.
- Golden fixture mới cho hồ sơ Cơ bản.
- E2E trên iPhone: người dùng mới lập plan Cơ bản từ đầu đến cuối.

## Ghi chú
_Agent điền khi làm._

### Penn duyệt tạo task ngày 2026-12-17

Cần Penn quyết trước khi code (sửa `docs/plan-engine-spec.md` phải được duyệt):
- Công thức đổi "pace chạy thoải mái" sang VDOT (có nguồn hay quy tắc app?).
- "Thành tích gần đây" ở chế độ Cơ bản có cần đủ điều kiện mục 2.2 (hết sức, leo dốc, GPS) hay chấp nhận tự khai?
- Chế độ Cơ bản có Crazy mode không.

### Quyết định cho 3 câu hỏi trên (đề xuất của AI, Penn duyệt 2026-12-17)

1. **Không đổi "pace chạy thoải mái" sang VDOT.** VDOT chỉ tính từ thành tích hết sức. Không có mốc: 2 tuần đầu chỉ chạy nhẹ theo thời gian, cường độ theo talk test / RPE 3–4; cuối tuần 2 xếp buổi test hết sức 3 km hoặc 5 km rồi mới tính VDOT và vùng pace.
2. **Nhận thành tích tự khai**, nhưng hỏi lại đúng điều kiện mục 2.2 dưới dạng có/không (≥ 3 km, trong 6 tuần, hết sức, đường gần như phẳng). Có câu "không" thì xử lý như không có mốc. Gắn nhãn nguồn "Người dùng khai". Không tự trừ VDOT. Xếp buổi test xác nhận trong tuần 2–3.
3. **Chế độ Cơ bản không có Crazy mode.** Nút hiện nhưng khoá, kèm dòng "Cần dữ liệu Nâng cao".

Ba quyết định này cần đưa vào `docs/plan-engine-spec.md` khi làm T59 (sửa spec vẫn phải Penn duyệt nội dung cụ thể).

### Làm task (2026-12-18, Claude)

- Penn duyệt hết plan và cho AI tự đưa công thức theo khoa học rồi ghi spec (2026-12-18). Spec mới: §1.3.
- Làm đúng 3 quyết định ngày 17/12. Bản nháp đầu từng đổi pace nhẹ sang VDOT; đã bỏ vì trái quyết định 1.
- Dữ liệu: `planMode`, `selfHistory`, `selfResult` (có `allOut`, `flat`) trong facts hồ sơ; không cần migration (facts lưu JSON).
- Snapshot chỉ ghi `planMode`/`paceBasis` khi là Cơ bản, nên mã băm plan Nâng cao cũ không đổi.
- Engine: tuần test của plan thường không xếp bài chất lượng và chạy nhẹ theo thời gian (giữ V05). Ở Nâng cao, tuần test chỉ có khi chưa có pace, nên không đổi hành vi.
- Crazy: API trả `crazy_needs_advanced`, nút trong wizard khoá kèm "Cần dữ liệu Nâng cao".
- Sửa test e2e `crazy-mode.spec.ts`: kiểm vùng chạm bằng `expect.poll`, vì lớp nền sheet đang đóng che nút (lỗi chập chờn có sẵn).
- security-reviewer: PASS; đã sửa 2 Low (chặn ngày tự khai cũ hơn 1 năm, test tạo plan Crazy ở Cơ bản). Low về `timeS` theo cự ly: để domain (VDOT) chặn, ghi ở spec.
- science-checker lượt 1: FAIL. V02 chỉ tìm test ở tuần 1, nên plan Cơ bản không duyệt được. Chạy dài tuần test thành 120 phút (bài nặng thứ hai). Đã sửa cả hai: V02 xét 2 tuần đầu ở Cơ bản, chạy dài tuần test không được nặng. Thêm test V01–V15 cho 4 cự ly × 3 mức km × có/không mốc; ghi mức bằng chứng cho hạn 28 ngày và giới hạn nhập ở §1.3.
