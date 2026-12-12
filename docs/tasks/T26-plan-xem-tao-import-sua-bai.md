# T26 · Plan: xem, tạo, import, sửa bài

| | |
|---|---|
| Giai đoạn | M6 · Màn hình |
| Module | plans, web |
| Phụ thuộc | T16, T15 |
| Nhãn | — |
| Màn hình mẫu | [`MPlan`](../../design/screens/MPlan.html), [`MPlans`](../../design/screens/MPlans.html), [`MPlanWizard`](../../design/screens/MPlanWizard.html), [`MPlanImport`](../../design/screens/MPlanImport.html), [`MWorkoutEdit`](../../design/screens/MWorkoutEdit.html), [`Plan`](../../design/screens/Plan.html), [`Plans`](../../design/screens/Plans.html), [`PlanWizard`](../../design/screens/PlanWizard.html), [`PlanImport`](../../design/screens/PlanImport.html) |
| Spec | spec §4, §7 |

## Mục tiêu
Quản lý plan đầy đủ.

## Phạm vi
- Danh sách plan, plan theo tuần (hàng lưới, tuần này tô lime)
- Wizard tạo plan thường (dùng engine, hiện kiểm tra mục tiêu)
- Import JSON `runplanner.plan/v1` (Zod, giới hạn 256 KB) qua validator
- Sửa một bài (chạy lại validator)

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Plan import vi phạm quy tắc Chặn không kích hoạt được
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- E2E 2 profile
- Unit test schema import

## Ghi chú
### Claude duyệt thay Penn ngày 2026-12-12 (Penn uỷ quyền)

1. V13 phát lại từ snapshot gồm cả chỉ dẫn import hoặc sửa. Spec §0 đã định nghĩa snapshot là toàn bộ đầu vào.
2. Import v1 dùng mốc hợp lệ, bắt đầu hôm nay, tối đa 182 ngày, nhận chỉ dẫn theo vùng và từ chối trường ngoài schema.
3. Khi đầu vào đổi, phải xem lại nháp. Khi sửa plan đang áp dụng, giữ mốc lịch sử của snapshot và kiểm lại điều kiện an toàn hiện hành.
4. Kích hoạt thủ công. Có thể dời một bài trong cùng tuần và giai đoạn. Xếp hàng, tạm dừng, sửa hàng loạt và xoá bài ngoài T26.

- Lượt 1 tạo, lưu, xem và kích hoạt plan từ engine, gồm Crazy.
- Lượt 2 import JSON và phát lại từ chỉ dẫn import.
- Lượt 3 sửa từng bài, phát lại từ chỉ dẫn sửa và kiểm khi ghi.

- Lượt 2 nhận trực tiếp JSON `runplanner.plan/v1` qua API import. Worker xác thực phiên trước khi đọc, đếm tối đa 256 KiB UTF-8 theo luồng và báo tối đa 20 lỗi theo vị trí. Giới hạn mỗi bài 24 nút và 60 bước sau khi bung lặp. Giới hạn toàn plan 3.000 bước.
- Import chỉ dùng mốc hợp lệ, PAR-Q âm, có mốc nhịp tim, lịch rảnh và km nền. Ngày bắt đầu bằng hôm nay, race khớp hồ sơ và cách tối đa 182 ngày. Tuần theo lịch thứ Hai–Chủ nhật của engine. Bài nặng theo đúng §7: có đoạn T, I, M, HM, hoặc chạy dài trên 90 phút. Chạy dài là bài gắn `long` hoặc bài bất kỳ rơi vào ngày chạy dài, nên gắn `easy` cho ngày đó vẫn bị tính.
- Worker tính pace, thời lượng hoặc quãng đường còn thiếu, tải, mục tiêu và trace. V13 phát lại từ snapshot có phiên bản riêng chứa đầu vào T11 và JSON đã parse. Dùng chung điều kiện ghi ở D1 và lưu qua `If-Match` cùng `Idempotency-Key`. API lưu được nháp có quy tắc Chặn. UI tắt lưu khi có Chặn và API kiểm lại khi kích hoạt.

### Để Penn xem lại

- Thay trạng thái xếp hàng bằng bản nháp. Xác nhận thủ công khi thay plan đang áp dụng.
- Wizard dùng bốn cự ly của engine, lịch rảnh và gym từ hồ sơ. Các mức thời gian mục tiêu do engine tính.
- Trạng thái đồng hồ là “Chưa hỗ trợ đồng bộ đồng hồ”. Ngày đã qua hiển thị “Chưa đối chiếu buổi chạy”.
- Bảng desktop mở hàng tuần để xem các bài. Cột xem trước của wizard hiện sau khi tính lịch. Nút kích hoạt nằm sau các quy tắc kiểm tra.
- Worker giới hạn plan thường trong 366 ngày để giới hạn thời gian sinh lịch và kích thước dữ liệu lưu.
- Prompt import chỉ chứa hướng dẫn và ví dụ giả, không kèm dữ liệu cá nhân hay thể lực. Từ chối trường ngoài schema. Màn import không có nút nhờ AI của app.
- Race quá gần cho lịch thường dẫn sang Crazy. Trần 3.000 bước sau bung lặp giữ dữ liệu lưu dưới giới hạn hàng D1.
- `Xem lại bản nháp` mở lại JSON đã lưu để kiểm tra và lưu một bản nháp mới.
- **Import không cộng tiến bộ.** Mẫu tuần chất lượng của §3.4 chỉ định nghĩa cho lịch do engine xếp, nên dòng tiến bộ của plan import luôn là 0 giây. Giao diện ghi “Plan nhập từ file không được cộng phần tiến bộ.”. Có muốn đặt điều kiện để import được cộng không?
- **Bài E thường trên 90 phút** (không phải chạy dài, không rơi vào ngày chạy dài) hiện không phải bài nặng theo §7. Có muốn tính là bài nặng không? Nếu có thì lịch HM 60–70 km/tuần do engine sinh cũng bị ảnh hưởng.
- **Mã V cho hai mục Cảnh báo của §4** (chạy dài, tuần hồi phục): hiện plan import có danh sách cảnh báo riêng, không chặn và không nằm trong V01–V15. Có muốn thêm mã V và áp dụng cho mọi loại plan không?
- **§0.2 chưa nói về nguồn lịch do AI ngoài soạn.** Với import, quãng đường và thời lượng bài lấy từ JSON người dùng dán vào, pace và mục tiêu do code tính. Cần Penn chốt cách ghi trong spec.
- **Chưa có trần số bản nháp mỗi người** (security-reviewer, mức Low). Cần Penn chọn số.
- Spec chưa nói cách áp dụng trần 30% cho tuần cụt (thiếu km đã chạy trước ngày bắt đầu), nên cảnh báo này bỏ tuần cụt. Tuần có taper được bỏ theo §4. Trần phút vẫn áp dụng cho cả hai.
- Tuần hồi phục lấy theo lịch engine (mỗi tuần thứ tư). Plan import đặt tuần nhẹ ở tuần khác vẫn có thể nhận cảnh báo.

### Kết quả lượt 2 (Claude review ngày 2026-12-12)

- Review độc lập không thấy đường lách quy tắc Chặn. Import dùng chung cổng kích hoạt với lượt 1, và V13 dựng lại lịch từ snapshot và JSON đã lưu.
- Đã sửa sau review: tên plan và tên bài chặn thêm ngắt dòng Unicode và surrogate lẻ, km tuần trong bảng xem trước còn một số lẻ, nút trên điện thoại rộng hết thẻ, vị trí lỗi viết hoa chữ đầu.
- Trước vòng sửa, `pnpm check`: 1.256 test đạt, 1 bỏ qua. Bộ test chạy riêng: 13 đạt. `pnpm test:e2e`: 234 đạt, 4 bỏ qua. `security-scan.sh`: sạch, 58 test đạt.
- `security-reviewer`: ĐẠT, có hai góp ý mức Low. Đã sửa góp ý về tổng số nút: đếm nút mỗi bài (24) và cả plan (3.000) rồi dừng trước khi Zod tạo lỗi. Góp ý về trần số bản nháp nằm ở mục “Để Penn xem lại”.
- `science-checker` lần 1: LỆCH SPEC. Đã sửa, lần 2 (2026-12-12): KHỚP SPEC. Các điểm đã sửa:
  - bài T, I hoặc HM dài 1 m vẫn được cộng tới 2% tiến bộ: import không còn tuần chất lượng, V12 và V13 vẫn kiểm;
  - mọi bài trên 90 phút bị tính là bài nặng: dùng chung `isHardWorkout` với validator. Lịch HM 60, 65 và 70 km/tuần của engine nhập lại đạt đủ 15 quy tắc;
  - thiếu cảnh báo của §4: thêm cảnh báo chạy dài trên 30% km tuần, trên 150 phút (HM) hoặc 180 phút (marathon), và tuần hồi phục không giảm 20–30%. Cảnh báo hiện ở xem trước import và màn kiểm tra.
- Sau vòng sửa, `pnpm check`: 1.287 test đạt, 1 bỏ qua. Bộ golden: 13 đạt. `pnpm test:e2e`: 234 đạt, 4 bỏ qua. `security-scan.sh`: sạch, 58 test đạt.

### Lượt 3: sửa một bài (2026-12-12)

- Màn `/plans/:id/workouts/:workoutId/edit`, mở từ nút “Sửa bài” trong lịch. Sửa được tên, loại, bước, khối lặp và dời ngày. Máy chủ tính lại mọi pace, km, thời lượng và mục tiêu. Nút Lưu chỉ bật khi bản xem trước khớp form và không quy tắc Chặn nào đỏ. Khi có Chặn, màn ghi rõ mã và lý do.
- API: `GET`, `POST .../preview` và `PATCH` trên `/api/plans/:id/workouts/:workoutId`. Hai API sau cần `If-Match`.
- Chỉ dẫn sửa nằm trong `inputs_snapshot`, bọc quanh snapshot gốc. V13 phát lại từ đó. Không đổi schema DB, golden hay `ENGINE_VERSION`. Plan chưa sửa giữ nguyên dữ liệu đã lưu.
- Ghi có điều kiện ở D1 như lượt 1. Hai lượt sửa, hoặc sửa và kích hoạt đồng thời thì chỉ một lượt thành công. ID bài không đổi, kể cả khi dời ngày.
- Sửa bài không làm tăng phần tiến bộ. Tuần có bài chất lượng bị sửa nhẹ đi không còn là tuần chất lượng. Với Crazy, sửa nhẹ một bài nặng làm mất toàn bộ phần tiến bộ. Plan import vẫn là 0 giây.

Claude quyết định thay Penn ngày 2026-12-12 (Penn uỷ quyền):

- Thêm API `GET` của một bài ngoài danh sách API trong plan, để form lấy bước đã gộp khối lặp và các ngày dời được.
- “Nhẹ đi” so theo cách thận trọng: đổi loại, giảm km hoặc thời gian, rút ngắn một đoạn nhanh, hay kéo dài nghỉ giữa các đoạn đều tính là nhẹ đi.
- PAR-Q hiện tại dương tính thì không sửa được bài của plan có bài nặng. Bản nháp có hồ sơ đã đổi, hoặc đã sang ngày khác, phải xem lại trước khi sửa.
- Plan chưa có pace từ mốc chạy, hoặc chỉ chạy nhẹ, chỉ đổi được tên và ngày.
- Trần 3.000 bước của import áp dụng cho cả plan đã sửa.
- Nút trong màn mẫu “Lưu và cập nhật đồng hồ” thành “Lưu bài tập”, kèm dòng “Chưa hỗ trợ đồng bộ đồng hồ”. Bỏ “Áp dụng cho” và “Xoá bài” vì ngoài phạm vi đã duyệt. Thêm nút đưa bước lên, xuống.

Kết quả kiểm tra: `pnpm check` xanh: 1.358 test đạt, 1 bỏ qua, và bộ test chạy riêng 13 đạt. `pnpm test:e2e`: 238 đạt, 4 bỏ qua. `security-scan.sh`: sạch, 58 test đạt. Đã chụp iPhone và desktop để so với màn mẫu. `security-reviewer`: ĐẠT, một góp ý Low. `science-checker`: lệch một điểm ở §7 (dời bài dễ trên 90 phút khỏi ngày chạy dài vẫn bị tính là bài nặng), Claude đã sửa đúng theo gợi ý và thêm test.

Để Penn xem lại:

- **Dời ngày ít khi dùng được với lịch engine.** Engine xếp bài vào mọi ngày rảnh nên thường không còn ngày trống. Chưa có đổi chỗ hai bài. Có muốn thêm không, hay để T19 (xếp lại tuần) lo?
- **Sửa nhẹ một bài có thể không đổi mục tiêu.** Trần tiến bộ 2% đạt ở 4 tuần chất lượng, nên plan còn từ 4 tuần chất lượng trở lên vẫn giữ nguyên mục tiêu. Đây là cách tính của spec.
- **Plan lưu bằng engine cũ không sửa được** khi `ENGINE_VERSION` tăng, vì V13 không phát lại được. Cần tạo lại plan.
- Sửa một bài có thể tính lại số truy vết của bài đã qua trong cùng tuần (km tuần, giờ tới bài nặng kế tiếp). Nội dung, ngày và tên của bài đã qua không đổi.
- **Mốc quá 6 tuần thì không sửa được bài nào của plan đang áp dụng**, kể cả đổi tên, vì V01 chặn (mục 1.1). Plan dài sẽ gặp việc này. Có miễn hạn mốc khi chỉ sửa bài không?
- Quy tắc “sửa nhẹ đi thì mất tuần chất lượng” chưa có trong spec §3.4 và §4.2. Penn đồng ý thì ghi vào spec.
- Hai API xem trước và lưu bài sửa phát lại lịch ba lần mỗi lượt, chưa có hạn mức riêng ngoài 100 yêu cầu/phút (bảo mật, mức Low).
