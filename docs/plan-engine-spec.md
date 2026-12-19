# Run Planner — Đặc tả bộ máy lập plan

Tài liệu này là luật cho mọi code sinh plan trong Run Planner: plan thường, Crazy mode và mọi đề xuất chỉnh plan. Code nào sinh hoặc sửa bài tập phải tuân theo đúng tài liệu này. Khi một quy tắc ở đây thay đổi, phải tăng `ENGINE_VERSION`.

## 0. Ba nguyên tắc không được phá

1. **Tất định (deterministic).** Cùng một bộ dữ liệu đầu vào và cùng `ENGINE_VERSION` thì luôn ra đúng một plan, giống nhau từng buổi. Không dùng số ngẫu nhiên, không dùng seed, không phụ thuộc giờ chạy code.
2. **Con số do code tính, không do AI.** Pace, km, số buổi, ngày taper, mục tiêu thời gian đều tính bằng hàm thuần trong `engine/`. Mô hình ngôn ngữ (LLM) chỉ được làm hai việc:
   - viết phần giải thích và nhận xét (hiện trên trang với nhãn **AI**);
   - đề xuất thay đổi dưới dạng diff có cấu trúc. Diff này phải chạy qua bộ kiểm tra ở mục 7 như mọi plan khác, và người dùng phải duyệt.
3. **Không đủ dữ liệu thì không lập plan.** Nếu thiếu dữ liệu bắt buộc ở mục 1, app hiện danh sách còn thiếu và cách lấy. App không tự đoán và không dùng giá trị mặc định thay cho dữ liệu bắt buộc.

Mỗi plan lưu kèm:
- `inputs_snapshot`: toàn bộ dữ liệu đầu vào tại thời điểm tạo, dạng JSON đã chuẩn hoá;
- `inputs_hash`: SHA-256 của snapshot;
- `engine_version`;
- kết quả từng quy tắc kiểm tra (mục 7);
- `rationale` cho từng buổi: buổi này để làm gì, pace lấy từ đâu.

## 1. Dữ liệu cá nhân hoá

### 1.1 Bắt buộc (thiếu là không tạo plan)

| Nhóm | Dữ liệu | Nguồn | Hạn dùng |
|---|---|---|---|
| Race | Cự ly, ngày, giờ xuất phát. Tổng leo dốc của đường chạy **không bắt buộc** (Penn duyệt 2026-12-17, T60): engine không dùng số này để tính, chỉ hiển thị; không biết số thì người dùng chọn Đường phẳng / Có dốc / Không rõ | Người dùng nhập | — |
| Race | Nhiệt độ dự kiến lúc xuất phát | Dự báo thời tiết; nếu race còn hơn 10 ngày thì lấy trung bình khí hậu của tháng đó | Cập nhật mỗi ngày trong 10 ngày cuối (hạn 24 giờ kể từ lần cập nhật) |
| Lịch sử tập | Km mỗi tuần trong 12 tuần, số buổi chạy mỗi tuần, chạy dài nhất trong 4 tuần | Garmin | Đồng bộ trong 48 giờ gần nhất |
| Mốc thành tích | Một race hoặc test hết sức từ 3 km trở lên, hợp lệ theo mục 2.2 | Garmin + check-in | Không cũ hơn 6 tuần; quá hạn thì xếp buổi test |
| Nhịp tim | HRmax đo được (cao nhất trong 12 tháng ở bài hết sức) hoặc LTHR; nhịp tim nghỉ | Garmin | 12 tháng (HRmax và LTHR, theo ngày đo), 7 ngày (nghỉ) |
| Lịch sống | Ngày chạy được, thời gian tối đa mỗi ngày, ngày chạy dài | Người dùng nhập | — |
| Gym | Ngày tập chân, ngày tập phần trên | Người dùng nhập + Garmin | — |
| Chấn thương | Đau hiện tại (0–10, theo vị trí), chấn thương trong 6 tháng | Người dùng nhập | Hỏi lại mỗi lần tạo plan |
| Sức khoẻ | Bảng câu hỏi PAR-Q+ | Người dùng nhập | 12 tháng |

PAR-Q+ có câu trả lời "Có" thì app khuyên hỏi bác sĩ trước và chỉ cho phép chạy E, kể cả khi chưa có mốc hoặc mốc đã quá hạn. Chấm E bằng vùng nhịp tim đo được nếu có HRmax hoặc LTHR, nếu thiếu cả hai thì dùng RPE 2–3/10. Trong trường hợp này không xếp test hết sức hoặc đặt mục tiêu thành tích.

Khi chưa có dự báo nhiệt, plan vẫn có thể sinh từ các đầu vào còn lại. Mục tiêu ghi `RACE_FORECAST_UNKNOWN` và `HEAT_NOT_APPLIED` theo mục 3.5.

### 1.2 Không bắt buộc (có thì plan chính xác hơn)

- **HRV ban đêm:** cần ít nhất 14 đêm để có mức nền.
- **Giấc ngủ:** thời lượng và điểm.
- **Check-in sau buổi chạy:** RPE (cảm nhận mức gắng sức), đau, cảm giác chân.
- **Km của giày đang dùng.**
- **Thành tích cũ (PB):** chỉ để tham khảo, không dùng làm mốc vì không phản ánh sức hiện tại.

### 1.3 Chế độ Cơ bản (T59)

Cho người mới chưa có đồng hồ hoặc chưa đồng bộ Garmin. Chế độ Nâng cao là mặc định; mọi quy tắc trên vẫn áp dụng cho nó. Ba quyết định gốc do AI đề xuất, Penn duyệt 2026-12-17; chi tiết số do AI đề xuất theo khoa học, Penn duyệt chung 2026-12-18.

- **Mục được miễn ở V01:** HRmax/LTHR, nhịp tim nghỉ, lịch gym (gym trống nghĩa là không tập gym). Plan không có vùng nhịp tim; mỗi buổi có pace khi có mốc, chưa có mốc thì chạy nhẹ theo thời gian (RPE 2–3/10, nói chuyện được).
- **Lịch sử tự khai:** km mỗi tuần, số buổi mỗi tuần, buổi dài nhất trong 4 tuần gần đây. Chỉ dùng khi lịch sử Garmin không đủ. Hạn dùng 28 ngày (bằng cửa sổ 4 tuần, **quy tắc app**). Giới hạn nhập (chặn dữ liệu sai, không phải ngưỡng tập, **quy tắc app**): ≤ 250 km/tuần, ≤ 14 buổi/tuần, buổi dài nhất ≤ 100 km. Giá trị được chép cho cả 12 tuần, nên mọi giới hạn tăng tải (mục 4) tính trên con số người dùng khai.
- **Không đổi "pace chạy thoải mái" sang VDOT.** VDOT chỉ tính từ thành tích hết sức.
- **Thành tích gần đây tự khai:** cự ly 3 km, 5 km, 10 km, 15 km, half hoặc marathon; thời gian (6 phút đến 8 giờ, **quy tắc app**; thành tích phi lý bị VDOT loại); ngày (không ở tương lai; API chặn ngày cũ hơn 1 năm; chỉ dùng làm mốc trong 42 ngày). Hỏi lại điều kiện mục 2.2 bằng hai câu có/không: đã chạy hết sức, đường gần như phẳng. Có câu "không" thì xử lý như chưa có mốc. Khi nhận thì coi như RPE 9, GPS ổn định, leo dốc 0 m; nguồn ghi "Bạn nhập" và plan ghi "Pace ước lượng từ kết quả bạn tự khai". Không tự trừ VDOT.
- **Mốc đo bằng đồng hồ luôn thắng mốc tự khai.**
- **Buổi test ở tuần 2:** chưa có mốc thì tuần 1 chỉ chạy nhẹ, buổi test hết sức (3K hoặc 5K theo mục 4) xếp ở tuần 2. Có mốc tự khai thì vẫn xếp buổi test xác nhận ở tuần 2. Tuần 2 không thuộc taper và không là tuần hồi phục mới dùng; nếu không, test ở tuần 1 như chế độ Nâng cao. **Quy tắc app:** tuần có test của plan thường không xếp bài chất lượng, các buổi nhẹ chạy theo thời gian và chạy dài không vượt ngưỡng bài nặng (90 phút), để test là bài nặng duy nhất và giữ V05. V02 ở chế độ Cơ bản tìm buổi test trong hai tuần đầu.
- **Không có Crazy mode.** Nút Crazy hiện nhưng khoá, kèm dòng "Cần dữ liệu Nâng cao"; API trả `crazy_needs_advanced`.
- Trace ghi `pace_source.basis = self_reported_result` khi pace lấy từ mốc tự khai.

## 2. Mốc thành tích và vùng tập

### 2.1 Từ mốc ra vùng pace
- Dùng hệ VDOT của Jack Daniels để quy mốc thành tích ra các vùng E, M, T, I, R. Bảng VDOT được lưu trong code dưới dạng hằng số, kèm test so với bảng gốc.
- Bảng VDOT do app tính từ công thức Daniels & Gilbert (1979) cho VDOT 30–85 ở 3K, 5K, 10K, 15K, HM, marathon (`scripts/generate-vdot-table.mjs`); chỉ nhận mốc ở đúng các cự ly này. VDOT lẻ nội suy tuyến tính, làm tròn 1 chữ số.
- Pace tập lưu trong bảng sinh sẵn (`scripts/generate-training-pace-table.mjs`), đối chiếu với máy tính chính thức của Daniels, VDOT O2 (vdoto2.com, 31 điểm Penn nhập ngày 2026-12-07, lệch tối đa 2 s/km):
  - VDOT từ 40: theo % VO2max của công thức Daniels & Gilbert, E 62,1–70,15%, T 88%, I 97,25%. Các % này khớp từ số liệu VDOT O2, không phải số của sách.
  - VDOT dưới 40: VDOT O2 cho pace E/T/I nhanh hơn công thức, chênh tới 46 s/km ở VDOT 28,5. App nội suy tuyến tính giữa các điểm VDOT O2.
  - M = pace marathon tương đương. R = pace I − 15 s/km (6 s mỗi 400 m).
  - Hai loại test khác nhau về bản chất: bảng VDOT và thời gian tương đương so với VDOT O2 là kiểm độc lập; pace E/T/I là kiểm độ khớp (các % và điểm nội suy lấy từ chính số liệu VDOT O2). Vùng dưới 40 có thêm kiểm chéo bỏ-một-điểm (lệch ≤ 2 s/km).
  - Dải M/T/I/R chạy từ pace ở VDOT tới pace ở VDOT − 1. Pace làm tròn tới giây, đầu nhanh làm tròn lên.
- Mốc chạy trong nóng **không** được hiệu chỉnh nhiệt: dùng thời gian thật, nóng hơn 28°C thì gắn cờ (mục 2.2, 3.3). Mốc có leo dốc **không** hiệu chỉnh: leo từ 30 m mỗi 5 km thì không dùng làm mốc (mục 2.2).
- Vùng nhịp tim lấy từ HRmax hoặc LTHR đo được. **Không dùng công thức 220 − tuổi.** Có LTHR thì dùng vùng Friel theo %LTHR (Z1 < 85, Z2 85–89, Z3 90–94, Z4 95–99, Z5 ≥ 100); chỉ có HRmax thì dùng vùng Daniels theo %HRmax (E 65–79, M 80–89, T 88–92).
  - Bảng Daniels đã đối chiếu nguyên văn với Daniels' Running Formula bản 4 (2026-12-08): E "about 65 to 79 percent of maximum heart rate", M "about 80 to 89 percent", T "88 to 92 percent" cho vận động viên đã tập tốt (giao diện phải nói rõ điều kiện này; người mới tập dựa vào pace T).
  - Sách **không** cho % HRmax của I và R, nên app không có vùng nhịp tim cho I/R: I/R luôn chấm theo pace.
  - Vùng Friel đối chiếu nguyên văn với bài "Quick Guide to Setting Zones" của Friel (TrainingPeaks, © 2009).
  - Khe 79–80% và trên 92% không thuộc vùng nào; chỉ số thời gian ở từng vùng (mục 11.2) xếp nhịp rơi vào khe là "ngoài vùng". App gộp Z5a/b/c của Friel thành Z5 ≥ 100%.
- Thiếu dữ liệu để xét mốc (Penn xác nhận 2026-12-07): điều kiện bắt buộc (hết sức, leo dốc, GPS) thiếu số liệu thì không dùng mốc; điều kiện gắn cờ (nhiệt, giấc ngủ, gym chân) thiếu số liệu thì vẫn dùng nhưng gắn cờ.

### 2.2 Điều kiện để một buổi test hoặc race được dùng làm mốc
- Là buổi hết sức: RPE từ 9/10, hoặc nhịp tim trung bình nửa sau bài từ 90% HRmax. **Quy tắc app** (T11, Penn duyệt 2026-12-11): khi buổi chạy đã lưu không có RPE và không tính được tỉ lệ nhịp tim nửa sau, Penn xác nhận đó là bài hết sức cũng được tính là bằng chứng. Có RPE dưới 9/10 hoặc tỉ lệ nhịp tim dưới 90% thì xác nhận không thay được bằng chứng đó.
- Nhiệt độ không quá 28°C. Nóng hơn thì vẫn dùng được (thời gian thật, không hiệu chỉnh, mục 3.3) nhưng bị gắn cờ `HOT`. Trên 32°C thì không dùng làm mốc (`TOO_HOT`): mốc chạy trong nóng như vậy kém đại diện cho sức thật. Cả hai ngưỡng là **quy tắc app** (28°C theo spec ban đầu; 32°C Penn duyệt 2026-12-07, giữ lại 2026-12-08), không có nghiên cứu làm nguồn.
- Tổng leo dốc dưới 30 m cho mỗi 5 km.
- GPS ổn định, hoặc quãng đường đã được đo chuẩn.
- Đêm trước ngủ từ 6 giờ và không tập chân trong 48 giờ trước. Thiếu điều kiện này thì vẫn dùng được nhưng bị gắn cờ.

## 3. Đặt mục tiêu

### 3.1 Quy đổi
(Penn duyệt 2026-12-08 ở T13.)
- Mốc và đích chỉ nhận cự ly chuẩn 3K, 5K, 10K, 15K, HM, marathon.
- **Cự ly đích tới half marathon:** công thức Riegel `T2 = T1 × (D2/D1)^1,07`.
  - Số mũ 1,07 theo Vickers & Vertosick 2016: "We chose a constant of 1.07 as an average"; trên 2.303 người chạy giải trí (39% nữ), Riegel "predicted race time reasonably well for distances up to a half marathon" (kiểm hiệu chuẩn HM p = 0,3; 10K p = 0,9). Bài không ghi rõ phép kiểm đó dùng đúng k = 1,07; suy từ phần Methods. Riegel 1981 nêu 1,05–1,06 cho nam chạy giải trí 40–70 tuổi (theo trích dẫn trong Vickers & Vertosick).
  - Hệ số sinh sẵn bằng `scripts/generate-riegel-table.mjs` nên lúc chạy chỉ nhân, không dùng `Math.pow` (tất định).
- **Marathon:** Riegel cho kết quả quá nhanh với người chạy giải trí ("dramatically underestimated marathon time", nhanh ≥ 10 phút với khoảng một nửa số người). Dùng **Model 1** của Vickers & Vertosick 2016 (Additional file 1, hệ số nguyên văn):
  - `v_Riegel = 42195 / (t × (42195/d)^1,07)` (m/s, `d` mét, `t` giây);
  - `v = 0,16018617 + 0,83076202 × v_Riegel + 0,06423826 × (dặm mỗi tuần / 10)`;
  - thời gian = 42195 / `v` (giây).
  - Sai số trên tập kiểm định: MSE 227,6 (Model 1) so với 380,7 (Riegel); trung vị sai số −1:47 so với −10:09.
  - Giao diện phải ghi hai quy tắc app dưới đây cạnh dòng quy đổi marathon.
  - Quy tắc app khi áp dụng: chỉ nhận mốc 5K, 10K, HM (cự ly có trong dữ liệu của bài); "typical weekly mileage" lấy km trung bình 4 tuần (V03) đổi ra dặm; mốc coi là đường đua "average" (không dùng hệ số chỉnh đường "difficult"/"fast", cổng mốc đã loại đường dốc). Thiếu km tuần thì trả lỗi, không đoán. Không dùng Model 2 (cần hai cuộc đua).
- **Làm tròn (quy tắc app):** thời gian quy đổi làm tròn **lên** tới giây; phần tiến bộ làm tròn **xuống** tới giây (không vượt trần, và mốc chậm hơn không bao giờ ra mục tiêu nhanh hơn); Mục tiêu là tổng các dòng; pace làm tròn lên tới giây mỗi km.

### 3.2 Sức bền (từ HM trở lên)
- **Không cộng giây sức bền** (Penn duyệt 2026-12-08, sau research):
  - HM: không có bằng chứng cần cộng thêm. Ở mức quần thể người chạy giải trí, Vickers & Vertosick không thấy Riegel lệch có ý nghĩa ở HM (p = 0,3, mục 3.1); điều này không chứng minh đúng cho từng người, nhất là người tập ít km. Vì vậy dòng "Không hiệu chỉnh sức bền" mang nhãn **quy tắc app**, không phải "nghiên cứu".
  - Marathon: km tuần đã nằm trong Model 1; cộng thêm là tính trùng.
  - Không tìm thấy hệ số được kiểm chứng để chỉnh **trên** dự đoán Riegel/VDOT theo km tuần hay chạy dài ở HM. Fokkema và cộng sự 2020 (HM: trên 32 km/tuần nhanh hơn 4,19 phút; chạy dài trên 21 km nhanh hơn 3,87 phút so với nhóm tham chiếu) là chênh lệch thời gian về đích giữa các nhóm, không phải hiệu chỉnh trên một mốc thành tích có sẵn. Người tập nhiều thường cũng chạy mốc nhanh hơn, nên cộng số này lên Riegel (vốn đã tính từ mốc) có nguy cơ tính trùng. Nikolaidis & Knechtle 2023 cần VO₂max đo trong phòng thí nghiệm và BMI, chỉ có nam. Hai bài chỉ dùng để tham khảo.
- **Ghi chú, không cộng giây (quy tắc app):** chạy dài nhất trong 4 tuần dưới 75% cự ly race (HM) hoặc dưới 24 km (marathon) thì ghi chú `LONG_RUN_SHORT`; thiếu km tuần hoặc chạy dài thì ghi chú `TRAINING_HISTORY_UNKNOWN`.

### 3.3 Hiệu chỉnh nhiệt
- **App KHÔNG hiệu chỉnh nhiệt cho mốc ở mọi cự ly** (Penn quyết định 2026-12-08, sau research). Mốc chạy nóng dùng thời gian thật; các ngưỡng 28°C (cờ) và 32°C (chặn) ở mục 2.2. Giao diện ghi "Mốc chạy lúc nóng, pace có thể chậm hơn sức thật. Nên test lại khi trời mát." Pace vì thế có thể hơi chậm hơn sức thật: đây là sai số về phía an toàn. Lý do:
  - Nhiệt làm chậm liên tục từ mức tối ưu, không có ngưỡng (El Helou 2012: "no threshold but a continuous process"; Ely 2007: chậm dần khi WBGT tăng từ 5 lên 25°C). Vì vậy "chỉ hiệu chỉnh trên 28°C" trái dữ liệu.
  - Nhưng độ lớn không áp được cho người đã quen nóng: dữ liệu El Helou là 6 giải ở xứ lạnh, người chạy chưa quen nóng gặp ngày nóng bất thường. Quen nóng giảm mạnh tác động (Racinais và cộng sự, MSSE 2015, đạp xe: công suất giảm 16% → 3% sau 2 tuần tập trong nóng). Áp nguyên bảng cho người tập ở xứ nóng sẽ hiệu chỉnh quá tay, pace quá nhanh, dễ chấn thương. Chưa có nghiên cứu lượng hoá mức giảm cho người chạy sống ở xứ nóng.
  - Ví dụ quá tay khi áp bảng El Helou cho mốc ngắn: 5K 25:00 ở 30°C từ VDOT 38,3 lên 54,3.
- **T33 (Penn duyệt 2026-12-09):** hiệu chỉnh dự báo ngày đua theo mục 3.5. Mốc thành tích dùng thời gian đo được để tra VDOT và tính mục tiêu cơ sở.

#### Tham khảo: El Helou 2012
Code đối chiếu ở `packages/domain/src/benchmark/heat-adjustment.ts` và `normalize.ts`, không export khỏi `@run-planner/domain`.
- Nguồn: El Helou và cộng sự 2012, Supplementary Table S3 (60 giải marathon 2001–2010), đối chiếu DOCX gốc 2026-12-08. Tốc độ giảm khi nhiệt độ lệch khỏi mức tối ưu, theo mô hình bậc hai của tác giả. Số trong bảng là đầu ra của mô hình, không phải số đo trực tiếp. Nhiệt độ thực đo chỉ từ 1,7°C tới 25,2°C (Results và Table 1; phần Discussion lại ghi Boston 2004 là 22,5°C).
- Bảng nam cho % mất tốc độ lớn hơn ở nhóm chậm; bảng nữ gần như bằng nhau giữa các nhóm. Tác giả **không** kết luận người chậm bị ảnh hưởng nhiều hơn ("at a population level, temperature causes its full effect whatever the initial capacity").
- Bốn nhóm theo tốc độ marathon ở nhiệt độ tối ưu, % mất tốc độ khi nóng hơn tối ưu.

  **Nam:**

  | Nhóm | Tốc độ | Tối ưu | +5°C | +10°C | +15°C | +20°C |
  |---|---|---|---|---|---|---|
  | P1 | 4,36 m/s | 3,81°C | 0,36% | 1,44% | 3,29% | 6,00% |
  | Q1 | 3,32 m/s | 6,02°C | 0,82% | 3,38% | 7,93% | 15,03% |
  | Trung vị | 2,96 m/s | 6,24°C | 0,95% | 3,91% | 9,26% | 17,73% |
  | Q3 | 2,62 m/s | 7,42°C | 1,12% | 4,61% | 11,01% | 21,42% |

  **Nữ:**

  | Nhóm | Tốc độ | Tối ưu | +5°C | +10°C | +15°C | +20°C |
  |---|---|---|---|---|---|---|
  | P1 | 3,78 m/s | 9,91°C | 0,75% | 3,06% | 7,16% | 13,47% |
  | Q1 | 2,93 m/s | 6,85°C | 0,63% | 2,58% | 6,00% | 11,18% |
  | Trung vị | 2,65 m/s | 6,75°C | 0,70% | 2,84% | 6,63% | 12,43% |
  | Q3 | 2,39 m/s | 7,35°C | 0,77% | 3,14% | 7,35% | 13,85% |

- Cách dùng đã cài (quy tắc app, đã thử trong T12): đổi mốc ra tốc độ marathon tương đương qua bảng VDOT; nội suy tuyến tính % mất tốc độ `L` theo nhiệt độ trong từng nhóm, rồi theo tốc độ giữa hai nhóm kề nhau (ngoài biên lấy nhóm biên; nhóm chọn theo tốc độ chưa hiệu chỉnh). Thời gian chuẩn = thời gian × (1 − L), hệ số mục 11.2 là `L / (1 − L)`. Lạnh hơn tối ưu thì không hiệu chỉnh. Nóng hơn tối ưu quá 20°C thì ngoại suy bậc hai, liên tục tại 20°C: `L(Δ) = L₂₀ + a·(Δ² − 400)`, `a = (L₂₀ − L₁₅) / 175`. Cờ `extrapolated` khi nóng hơn 25,2°C hoặc khi ngoại suy bậc hai. Chỉ áp cho mốc từ HM (cờ `distanceExtrapolated` cho HM). Hàm nhận `heatReference` (`men` | `women`) bắt buộc, không mặc định; trường hồ sơ chỉ cần nếu T33 chọn mô hình phân biệt nam/nữ.
- Ely 2007 chưa đọc được bản đầy đủ nên chưa dùng số liệu.

### 3.4 Phần tiến bộ được tính vào mục tiêu
- Chỉ được tính một phần nhỏ và có trần:
  - tối đa 0,5% cho Crazy mode dưới 4 tuần;
  - plan thường tính 0,5% cho mỗi tuần chất lượng, tối đa 2% cho mọi cự ly. Tuần chất lượng có đủ bài nặng theo lịch của giai đoạn và lịch rảnh sau khi áp dụng giới hạn số buổi. Tuần hồi phục và tuần chứa taper không tính.
- Đây là quy tắc thận trọng của app, không phải kết quả nghiên cứu.
- Lợi ích từ taper không cộng thêm nếu mốc thành tích đã được chạy khi chân còn tươi.
- T13 và T14 tính phần tiến bộ theo các quy tắc sau.
  - Crazy mode còn tối đa 27 ngày: trần 0,5% của thời gian quy đổi.
  - Crazy từ 28 ngày trở lên và phép tính mục tiêu riêng khi chưa có lịch plan thường ghi 0 s và `PROGRESS_RULE_PENDING`.
  - Tính phần tiến bộ trên thời gian quy đổi trước hiệu chỉnh nhiệt, làm tròn xuống tới giây rồi trừ khỏi mục tiêu. Dòng `PROGRESS` của plan thường ghi số tuần chất lượng và tỷ lệ áp dụng.
  - Taper không bao giờ cộng thêm. Mốc chạy khi chân không tươi (cờ thiếu ngủ, gym chân 48 giờ) cũng không được cộng; chỉ ghi chú (Penn để Claude chọn hướng thận trọng, 2026-12-08).

### 3.5 Đầu ra
Ba mức: An toàn, Mục tiêu, Tham vọng. Mỗi mức kèm pace và điều kiện để đạt. Không hiện "xác suất đạt" vì không có dữ liệu để tính xác suất đó một cách trung thực.

Quy tắc app (T13, Penn duyệt 2026-12-08; suy ngược từ ví dụ canvas, không có nghiên cứu làm nguồn):
- **An toàn** = Mục tiêu × 1,02, làm tròn lên 30 s. Điều kiện: tập đủ các buổi chính.
- **Mục tiêu** = tổng các dòng tính. Điều kiện: tập đủ các buổi chính, thêm buổi chạy dài khi race từ HM.
- **Tham vọng** = Mục tiêu × 0,985, làm tròn xuống 30 s. Điều kiện thêm: taper khoẻ.
- **Nhiệt ngày race (T33):** với đích 5K, 10K hoặc HM và dự báo nhiệt lúc xuất phát từ 15°C trở lên, cộng `round(t_cơ_sở × (min(nhiệt_độ_C, 35) − 15) / 360)` giây. Dùng nhiệt độ dự báo thô, kể cả phần thập phân. Chỉ làm tròn số giây cộng, không làm tròn nhiệt độ đến 1°C. `t_cơ_sở` là kết quả quy đổi cự ly đã làm tròn lên theo mục 3.1. Phần tiến bộ tính riêng theo thời gian cơ sở. Sau đó cộng các dòng để tính Mục tiêu và suy ra An toàn, Tham vọng.
  - Hệ số và phép làm tròn tới giây được suy ra từ đầu ra VDOT O2 và khớp 60 điểm chiều dự báo, gồm 6 điểm kiểm riêng. [Số liệu và ảnh T33](tasks/T33/README.md#kết-quả-đối-chiếu). Miền áp dụng do app chọn theo dữ liệu đã đo. Dòng `HEAT_FORECAST` ghi nhiệt độ, thời gian cơ sở, giây cộng và nguồn `vdot-o2`, với mức bằng chứng `app_rule`.
  - Trên 35°C ở cự ly được hỗ trợ, giữ mức cộng của 35°C, ghi nhiệt độ dự báo thô trong `HEAT_FORECAST` và thêm `RACE_HEAT_OUTSIDE_MODEL`. Phép chặn là quy tắc app. Thiếu dự báo, dự báo dưới 15°C hoặc đích ngoài 5K/10K/HM thì ghi `HEAT_NOT_APPLIED` (0 s). Đích ngoài phạm vi với dự báo trên 15°C cũng có ghi chú `RACE_HEAT_OUTSIDE_MODEL`. Ghi chú khi dự báo trên 28°C hoặc chưa có dự báo vẫn theo T13.
- Mỗi dòng tính trả về mã, số giây, đầu vào, nguồn và mức bằng chứng (mục 7); chuỗi tiếng Việt do giao diện dựng.

## 4. Cấu trúc plan

| Quy tắc | Giá trị | Cơ sở | Mức chặn |
|---|---|---|---|
| Mốc tính tăng km | Trung bình 4 tuần gần nhất, không lấy tuần cao nhất | Quy tắc app | Chặn |
| Tăng km | Tổng tăng trong 2 tuần liên tiếp dưới 30% | Nielsen và cộng sự 2014: người mới tăng hơn 30% trong 2 tuần dễ chấn thương do quãng chạy hơn | Chặn |
| Tuần hồi phục | Cứ 3–4 tuần có 1 tuần giảm 20–30% km | Thực hành huấn luyện phổ biến | Cảnh báo |
| Phân bố cường độ | Ít nhất 75% thời gian chạy ở vùng nhẹ (E) | Stöggl & Sperlich 2015; Seiler: vận động viên sức bền tập khoảng 80% ở cường độ thấp | Chặn |
| Số bài nặng | Mặc định 2 bài mỗi tuần, tối đa 3 | Stöggl & Sperlich 2015: 2 buổi cường độ cao mỗi tuần đủ tạo thích nghi | Chặn nếu hơn 3 |
| Khoảng cách bài nặng | Ít nhất 48 giờ giữa hai bài nặng. Chạy dài trên 90 phút hoặc có đoạn pace race tính là bài nặng | Quy tắc app | Chặn |
| Chạy dài | Không quá 30% km tuần, trừ tuần taper, hai ngoại lệ ở §4.1 "Chia km trong tuần" (phần chia đều của các buổi; buổi dài nhất 4 tuần trước plan, tối đa 40% km tuần), và tuần chưa có pace chia km theo phút ở §4.1 "Buổi E chưa có pace". Không quá 90 phút với 5K/10K ở mọi giai đoạn, 150 phút với HM và 180 phút với marathon | Quy tắc thực hành (Daniels: 25–30% km tuần); các ngoại lệ, trần 90 phút và trần marathon là quy tắc app | Cảnh báo |
| Độ dài mỗi buổi | Không buổi nào dài hơn 110% buổi dài nhất đã có. Mốc là giá trị lớn nhất trong ba số: buổi dài nhất 4 tuần trước plan, km nền chia số buổi mỗi tuần (để người chưa có buổi dài vẫn có buổi chạy), và buổi dài nhất đã xếp trong plan | Quy tắc app dựa theo Frandsen và cộng sự 2025 (nghiên cứu: buổi dài hơn quá 10% so với buổi dài nhất 30 ngày trước tăng nguy cơ chấn thương do quá tải). App cộng dồn buổi dài nhất cả plan thay vì cửa sổ trượt 30 ngày, nên trần lỏng hơn nghiên cứu một chút | Tự động |
| Gym chân | Không trong 48 giờ trước bài nặng. Dừng tập chân nặng 7 ngày trước race | Blagrove 2018: tập sức mạnh cải thiện hiệu quả chạy nên giữ gym, chỉ xếp lịch tránh bài nặng | Chặn |
| Taper | 5K/10K 7–10 ngày; HM 10–14 ngày; marathon 14–21 ngày. Giảm 41–60% khối lượng, giữ cường độ và số buổi | Bosquet và cộng sự 2007; Wang và cộng sự 2023 | Chặn |
| Nhiệt | Giữ dải pace trong plan. Khi nhiệt độ giờ tập trên 28°C, điều chỉnh hằng ngày chấm E/M/T theo vùng nhịp tim và dùng pace để tham khảo. I/R chấm theo pace. | Quy tắc app | Tự động |
| Thời gian mỗi buổi | Không vượt thời gian tối đa người dùng đã nhập cho ngày đó | Dữ liệu cá nhân | Chặn |

Mỗi buổi tập lưu: loại bài, mục đích, dải pace, dải nhịp tim, thời lượng, km ước tính, và vùng nào trong mục 2 sinh ra dải đó.

### 4.1 Bộ sinh plan thường (T14)

| Cự ly | Thời gian tối thiểu | Taper trước race | Khối lượng so với mốc | Trần chạy dài |
|---|---:|---:|---|---:|
| 5K, 10K | 6 tuần | 7 ngày | 50% | 90 phút |
| HM | 8 tuần | 10 ngày | 60% nửa đầu, 40% nửa sau | 150 phút |
| Marathon | 12 tuần | 14 ngày | 60% nửa đầu, 40% nửa sau | 180 phút |

Các lựa chọn cụ thể của bảng là **Quy tắc app** (Penn duyệt 2026-12-10). Race tách khỏi lịch tập. Taper bắt đầu trước race đúng số ngày trong bảng, kể cả khi rơi giữa tuần lịch. Hai bậc của HM và marathon chiếm số ngày bằng nhau. Mốc taper là trung bình km quy đổi đủ tuần của hai tuần thường gần nhất trước tuần bắt đầu taper, bỏ tuần hồi phục. Giữ số slot và vùng của bài chất lượng trong giới hạn lịch rảnh và khoảng cách an toàn. Phân bổ km của từng bậc theo sức chứa các slot trong toàn bậc. Nếu lịch rảnh khiến tổng mức giảm nằm ngoài 41–60% so với cùng các slot ở mức mốc, trả lý do lịch taper không khả thi.

**Quy tắc app** (Penn duyệt 2026-12-10):

- Khi taper HM và marathon có slot chạy dài phù hợp, giữ đoạn pace HM/M trong buổi chạy dài.
- Làm tròn lên tới mét ở bậc giữ 40% khối lượng để mức giảm không quá 60%.
- Với tuần có cả phần thường và taper, trừ km taper khỏi ngân sách cả tuần trước khi xếp phần thường.
- Buổi chạy dài có đoạn pace đua trong taper phải cách ngày race ít nhất 48 giờ.

- Dành ngày taper trước, rồi chia **giai đoạn** theo số ngày còn lại. Lấy số nhóm đủ bảy ngày để tính Xây dựng 40% và Cao điểm 20%, làm tròn xuống, tối thiểu một tuần mỗi giai đoạn. Đặt các ranh giới vào thứ Hai, dành phần dư cho Nền và gộp phần tuần cụt đầu/cuối vào giai đoạn kề. Mỗi giai đoạn trước taper kéo dài ít nhất bảy ngày. Nếu thiếu thời gian tối thiểu, trả lý do và gợi ý Crazy mode.
- Tính **km tuần** từ trung bình bốn tuần lịch đã hoàn tất. Km tăng **theo bậc** (T76, theo Daniels): tuần đầu lấy mức nền và giữ mức đó trong cả chu kỳ bốn tuần. Chỉ tăng ở tuần đầu mỗi chu kỳ sau (tuần thứ 5, 9, 13...), mỗi bậc tối đa 1,6 km nhân số buổi trong tuần (thực hành huấn luyện của Daniels, không phải nghiên cứu). Mọi tuần vẫn tăng tối đa 10% so với km đã xếp quy đổi đủ tuần của tuần thường trước. **Quy tắc app:** với 5K/10K, km tuần của plan thường không vượt 1,4 lần mức nền, vì cự ly ngắn không cần khối lượng cao như HM và marathon (chưa có nghiên cứu trực tiếp). Cứ tuần thứ tư giảm 25% so với tuần thường trước đó. Bỏ tuần hồi phục nếu chồng lên 14 ngày trước taper. Crazy mode không dùng bậc và không dùng trần 1,4 lần, giữ trần 10% mỗi tuần theo §4.2. Khi PAR-Q+ dương, giữ km mục tiêu quy đổi đủ tuần ở mức nền trước taper (trong giới hạn V04 và lịch rảnh) và bỏ tuần hồi phục.
- **V04** yêu cầu `(kmₙ + kmₙ₋₁) / (kmₙ₋₂ + kmₙ₋₃) < 1,30`. Cửa sổ đầu của plan lấy các tuần chưa có bằng mốc V03. Khi cả hai vế bằng 0, xem là không tăng. Trần 10% là quy tắc thận trọng của app, ngưỡng V04 vẫn áp dụng.
- Tuần lịch từ thứ Hai đến Chủ nhật. Với **tuần cụt**, phân bổ km theo tỉ lệ slot còn trong tuần hoặc trong từng bậc taper so với số slot của lịch rảnh đủ tuần. V04 dùng km quy đổi đủ tuần. Km đã chạy trước ngày bắt đầu chưa tính ở T14.
- **Bài chính** ở Nền gồm E, strides, chạy dài và một bài T ngắn. Xây dựng có T và I. Cao điểm có T và I cho 5K/10K. HM và marathon có một bài T và đoạn pace HM hoặc M nằm trong buổi chạy dài Cao điểm. Giữ bài T trước I khi thiếu chỗ. T14 xếp tối đa hai bài nặng mỗi tuần, với tuần cụt hoặc tối đa ba ngày chạy thì xếp tối đa một bài nặng ngoài chạy dài. Chạy dài trên 90 phút hoặc có đoạn pace race tính là bài nặng. Với HM và marathon, khi trần hai bài buộc bỏ I để giữ T và chạy dài nặng, hai buổi còn lại là mẫu tuần chất lượng theo §3.4. **5K/10K** (T76): chạy dài tối đa 90 phút nên không thành bài nặng và luôn còn chỗ cho I, vì I là cường độ đặc thù của cự ly này (Daniels). Mức bằng chứng: thực hành chuyên gia. **Quy tắc app:** tuần chỉ có một bài chất lượng ở Xây dựng và Cao điểm thì xen kẽ theo tuần chất lượng gần nhất (bỏ qua tuần không có bài T, I như tuần hồi phục): tuần đó có T mà chưa có I thì xếp I, ngược lại xếp T.
- **Taper giữ vùng đã tập** (T76, **Quy tắc app** suy rộng từ Bosquet 2007: giữ cường độ khi giảm khối lượng): bài chất lượng trong taper chỉ dùng vùng T hoặc I đã có ở hai tuần thường gần nhất trước taper, không đưa kích thích mới vào lúc giảm tải. Nếu vùng định xếp chưa được tập thì thay bằng vùng còn lại đã tập. Hai tuần đó không có T hoặc I thì taper không có bài T, I.
- **Chia km trong tuần** (T76, Quy tắc app): chạy dài luôn là buổi dài nhất của tuần, cả khi có pace. Tuần có pace: chạy dài lấy giá trị lớn nhất trong ba mức: 30% km tuần, phần chia đều của các buổi (không tính buổi test), và buổi dài nhất 4 tuần trước plan nhưng không quá 40% km tuần (bỏ mức cuối ở tuần hồi phục). Buổi E không dài hơn chạy dài. Ở tuần có cả phần thường và taper mà chạy dài nằm ở phần taper, buổi E của phần thường không dài hơn chạy dài đó. Không buổi nào vượt 110% buổi dài nhất đã có (§4). Tuần chưa có pace không dùng ba mức này mà chia theo phút (mục "Buổi E chưa có pace" bên dưới). Phần km không xếp được vì các trần này thì bỏ, tuần đó thấp hơn mục tiêu, V04 vẫn áp dụng.
- **Khởi động, hồi phục giữa lượt và hạ nhiệt** tính vào E. Mỗi tuần có ít nhất 75% thời gian dự kiến ở E. T tối đa 10% và I tối đa 8% km tuần. **Quy tắc app:** T ở Nền dùng tối đa một nửa trần T, I có ba lượt, strides có bốn lượt tối đa 20 giây. Với `n` lượt, lấy quãng E còn lại chia `n + 3` rồi làm tròn xuống theo mét. Khởi động hai phần, mỗi đoạn hồi phục một phần, hạ nhiệt hai phần cùng số mét dư. Thời lượng dự kiến của đoạn có pace dùng đầu chậm của dải. Dải pace HM dùng bảng thời gian HM, lấy đầu nhanh tại VDOT hiện tại và đầu chậm tại VDOT thấp hơn một điểm, giới hạn trong miền của bảng.
- Ưu tiên **ngày chạy dài** đã nhập. Ngày gym chân và ngày gym phần trên giữ theo lịch cố định. Khi bài nặng xung đột với gym chân hoặc bài nặng gần đó, chuyển sang slot rảnh đủ cách 48 giờ hoặc giảm về E và ghi lý do. Trong lịch chỉ có ngày, hai ngày lịch tương ứng 48 giờ. Dừng gym chân nặng trong bảy ngày trước race và ghi chú tuần race.
- Khi **chờ mốc (V02)** và PAR-Q+ cho phép, xếp test hết sức 5K vào slot hợp lệ đầu tiên của tuần một. Dùng 3K nếu mức nền dưới 20 km/tuần. Tính test là một bài nặng, cách bài nặng kế tiếp ít nhất 48 giờ. **Quy tắc app:** phần test dùng RPE 9–10/10, tối đa một nửa slot và 25% thời gian chạy dự kiến của tuần, tối thiểu bằng thời gian nhanh nhất của cự ly tại `VDOT_MAX`. Khởi động và hạ nhiệt chia đều thời gian còn lại của slot, giây lẻ cộng vào hạ nhiệt. Có kết quả thì sinh lại từ snapshot mới. Đích marathon có mốc 3K vẫn dùng được vùng tập, còn thời gian mục tiêu chờ mốc 5K, 10K hoặc HM theo mục 3.2. Khi không xếp được test hoặc taper, trả lý do có cấu trúc.
- **Buổi E chưa có pace** chấm theo HR hoặc RPE 2–3/10. Quãng đường và thời gian là các giới hạn dừng. **Quy tắc app:** buổi E ngoài buổi chạy dài tối đa 60 phút và không dài hơn buổi chạy dài trong tuần nếu có, cả về thời gian lẫn quãng đường. Khi chia km tuần, mỗi buổi nhận km theo tỉ lệ trần phút của nó (buổi E tính tối đa 60 phút, chạy dài tính trần của chạy dài), nên chạy dài 90 phút nhận km nhiều hơn buổi E 60 phút. Tỉ lệ này có thể vượt trần 30% km tuần; với hai hoặc ba buổi mỗi tuần, hai luật không thể cùng đạt, nên giữ chạy dài là buổi dài nhất (T75, T76). Trần 110% buổi dài nhất đã có (§4) vẫn áp dụng. Màn hình ghi "Tối đa N phút hoặc X km": gặp giới hạn nào trước thì dừng.
- **Dải nhịp tim** dùng Daniels E/M/T khi lấy HRmax làm tham chiếu. Khi dùng LTHR, **Quy tắc app** ánh xạ E sang hợp hai vùng Friel Z1–Z2, M sang Z3 và T sang Z4. I/R và đoạn pace HM dùng pace.

### 4.2 Crazy mode (T15)

Các lựa chọn về nhánh và cách lập lịch dưới đây là **Quy tắc app** (Penn duyệt 2026-12-10). Các ngưỡng và công thức được dẫn chiếu giữ nguồn và mức bằng chứng ở mục gốc.

- **Chọn nhánh theo số ngày lịch từ hôm nay đến race.** Race phải ở tương lai. Còn dưới 7 ngày thì chỉ xếp phần taper còn lại (`taper_only`). Crazy áp dụng từ 7 đến 41 ngày với 5K/10K, từ 7 đến 55 ngày với HM và từ 7 đến 83 ngày với marathon. Từ thời gian tối thiểu của plan thường theo §4.1, trả `CRAZY_TOO_LONG` và gợi ý plan thường (`use_standard`).
- **Mốc và test.** Xét hạn 6 tuần theo §1.1, điều kiện §2.2 và khả năng tra VDOT §2.1. Người dùng có thể chọn dùng mốc hợp lệ hoặc test lại. Khi mốc gắn cờ nóng, thiếu ngủ hoặc tập chân 48 giờ trước, chọn sẵn test lại. Khi mốc thiếu, quá hạn hoặc không dùng được, tìm slot test. Xếp test 5K, hoặc 3K nếu mức nền dưới 20 km/tuần, ở slot hợp lệ đầu tiên từ ngày mai. Dùng giới hạn thời lượng, RPE, khởi động và thả lỏng theo §4.1, cách bài nặng và gym chân ít nhất 48 giờ. Chừa ngày kế tiếp có slot chạy E hồi phục và toàn bộ taper sau ngày đó. Nếu xếp test làm taper không đạt mức giảm 41–60% thì coi như không đủ chỗ cho test. Nếu không đủ chỗ, dùng lại mốc hợp lệ nếu có. Khi không còn mốc phù hợp, chỉ xếp E theo HR hoặc RPE và để trống mục tiêu thời gian. PAR-Q+ dương luôn theo §1.1.
- **Các khối.** Xếp bài nhẹ trước test nếu có slot, test và hồi phục, tăng tải, taper, rồi tách race khỏi lịch tập. Trong ngày xác nhận kết quả test, giữ ngày test trong khối test và hồi phục, tránh xếp thêm một buổi lên ngày đã chạy. Khi chờ kết quả, dùng HR hoặc RPE cho các buổi E, để trống mục tiêu và ghi `REGENERATE_AFTER_TEST`. Sinh lại từ snapshot có kết quả để tính pace và bài chất lượng. Số buổi suy ra từ lịch rảnh. Khối tăng tải dùng mức nền trung bình bốn tuần, ngân sách tuần cụt theo slot, trần tăng 10% và điều kiện V04 như §4.1. Bỏ tuần hồi phục định kỳ. Bỏ tuần rỗng và tuần kết thúc trước hoặc trong khối test và hồi phục khi chọn mốc cho tăng tải và taper.
- **Bài chính.** Dùng dải vùng tập theo §2.1 và cấu tạo bài theo §4.1. Trong khối tăng tải, giữ T và, nếu lịch cho phép, I cho 5K/10K hoặc đoạn pace HM/M trong chạy dài cho HM/marathon. Trong phần tăng tải của tuần bắt đầu taper, dùng I nếu tuần chất lượng trước đã có T và còn slot phù hợp. Nếu thiếu chỗ cho I thì thử T. Trong tuần chỉ còn taper của HM/marathon, nếu không có chạy dài phù hợp thì thử đoạn pace HM/M ở slot khác đủ cách bài nặng và race theo §4, sau đó mới thử T. Giữ các đoạn tăng tốc ở buổi E phù hợp. Ưu tiên ngày chạy dài đã nhập. Áp dụng giới hạn thời gian E, T/I, số bài nặng, khoảng cách, trần chạy dài và dừng gym chân theo §4 và §4.1.
- **Taper.** Giữ độ dài và các bậc 7, 10 hoặc 14 ngày theo cự ly ở §4.1. Khi hôm nay nằm trong taper, hiển thị phần còn lại của từng bậc với cùng tỷ lệ. V09 kiểm độ dài phần có thể lên lịch từ hôm nay tới race. Giữ yêu cầu giảm 41–60% với cùng các slot tương ứng, kể cả khi chỉ còn phần cuối của taper. Dùng mốc taper theo §4.1 và mức nền V03 nếu chưa có tuần thường làm mốc. Trả lý do taper không khả thi nếu không thể đáp ứng lịch rảnh và các giới hạn. V02 cho phép nhánh chỉ E khi không có mốc và không xếp được test theo các điều kiện trên. V13 sinh lại đúng nhánh và lựa chọn mốc từ snapshot.
- **Mục tiêu và marathon.** Dùng §3.1–3.5 với số ngày tính từ ngày test khi có kết quả, hoặc hôm nay khi dùng lại mốc đã có. Áp trần tiến bộ 0,5% trong tối đa 27 ngày. Từ 28 ngày, phần tiến bộ là 0 giây và ghi `PROGRESS_RULE_PENDING`. Nếu cả lịch chỉ còn taper hoặc mốc có cờ thiếu ngủ/gym chân thì phần tiến bộ là 0 giây và ghi mã lý do `PROGRESS_SUPPRESSED_TAPER_ONLY` hoặc `PROGRESS_SUPPRESSED_BENCHMARK_NOT_FRESH`. Pace chiến thuật lấy pace mục tiêu đều. Với đích marathon, nếu chạy dài nhất trong bốn tuần dưới 24 km theo §3.2, vẫn sinh lịch để về đích an toàn, để trống mục tiêu thời gian, ghi `CRAZY_MARATHON_FINISH_ONLY` và gợi ý HM. Điều kiện cự ly mốc cho mục tiêu marathon giữ theo §3.1.
- **Truy vết.** Mỗi buổi dùng các trường và mã kiểm tra ở §10. Bộ kiểm tra chạy V01–V15 sau khi sinh lịch như §7.

## 5. Điều chỉnh hằng ngày

- **Theo HRV:** nếu HRV TB 7 ngày thấp hơn khoảng dao động bình thường của người đó (smallest worthwhile change, tính từ ít nhất 14 đêm), bài nặng hôm nay hoặc ngày mai được đề xuất đổi thành chạy nhẹ; công thức ở mục "Mức sẵn sàng và đề xuất theo HRV" bên dưới. HRV cao hơn khoảng chỉ hiển thị, không tạo đề xuất (AI chọn, 2026-12-18): HRV cao ở người tập sức bền có thể là dấu hiệu tốt hoặc bão hoà phó giao cảm, khó diễn giải. Vesterinen và cộng sự 2016 cho thấy xếp bài nặng theo HRV mỗi sáng giúp cá nhân hoá thời điểm tập nặng.
- **Đau:**
  - đau từ 3/10 ở một vị trí, hoặc đau làm đổi dáng chạy: bỏ bài nặng, đề xuất nghỉ;
  - đau kéo dài hơn 3 ngày: khuyên đi khám.
- **Ốm có sốt:** không chạy. Quay lại bằng chạy nhẹ.
- Mọi điều chỉnh đều là đề xuất và phải chạy lại bộ kiểm tra ở mục 7.
- **Hiển thị tín hiệu hồi phục (quy tắc app, Penn duyệt 2026-12-18).** Không phải đề xuất, chỉ để theo dõi; giao diện gắn nhãn "Quy tắc app".
  - Giấc ngủ, HRV đêm và nhịp tim nghỉ so với trung bình các ngày *trước* hôm nay: TB 7 ngày (từ hôm nay − 7 tới hôm qua) cần ít nhất 4 ngày có số đo; TB 28 ngày cần ít nhất 14. Không tính hôm nay, không ước lượng ngày thiếu, mỗi ngày tính một lần.
  - Làm tròn: nhịp tim nghỉ và HRV tới đơn vị, giấc ngủ tới phút.
  - Tổng kết tuần: một bài trong plan tính là "đã chạy" khi có buổi chạy cùng ngày, không xét loại bài hay thời lượng (khác cách ghép ở §11.1, vốn dùng để đánh giá bài).

- **Mức sẵn sàng và đề xuất theo HRV (AI đề xuất theo tài liệu khoa học, Penn cho phép 2026-12-18; T65).** Không có điểm 0–100: theo mục 11.3, gộp thành điểm tổng cần trọng số mà nghiên cứu chưa cung cấp. App xếp **mức** theo số tín hiệu vượt ngưỡng.
  - **HRV (Nghiên cứu: Plews 2012, 2013; Vesterinen 2016).** Dùng ln(HRV đêm). Cửa sổ ngắn: hôm nay − 6 tới hôm nay, cần ít nhất 4 đêm. Nền: hôm nay − 60 tới hôm qua, cần ít nhất 14 đêm; μ là trung bình, σ là độ lệch chuẩn mẫu của các giá trị ln. Dải bình thường (smallest worthwhile change) là μ ± 0,5σ. TB ngắn < μ − 0,5σ là **HRV thấp**; > μ + 0,5σ là **HRV cao** (chỉ hiển thị, không gắn cờ). HRV của Garmin là trung bình đêm, không phải rMSSD buổi sáng của các nghiên cứu: coi là xấp xỉ.
  - **Nhịp tim nghỉ (Quy tắc app; tham khảo Achten & Jeukendrup 2003, bằng chứng chưa thống nhất).** TB hôm nay − 6 tới hôm nay (≥ 4 ngày) cao hơn TB hôm nay − 28 tới hôm qua (≥ 14 ngày) từ 5 bpm trở lên: gắn cờ.
  - **Giấc ngủ (Quy tắc app; khuyến nghị người lớn ≥ 7 giờ, Watson 2015, AASM).** TB hôm nay − 6 tới hôm nay (≥ 4 đêm) dưới 7 giờ: gắn cờ.
  - **Mức:** HRV thấp, hoặc từ 2 cờ trở lên: **Thấp**. Đúng 1 cờ: **Vừa**. Không cờ: **Cao**. Không tính được tín hiệu nào: "Chưa đủ dữ liệu". Giao diện ghi rõ từng tín hiệu đã góp vào mức.
  - **Đề xuất:** HRV thấp và hôm nay hoặc ngày mai có bài nặng (không phải bài test mốc): người dùng có thể tạo đề xuất đổi bài đó thành chạy nhẹ cùng ngày (cùng cách thay như đề xuất đau). Đề xuất vào hộp thư (T28), chạy lại bộ kiểm tra mục 7, duyệt mới áp dụng.
  - Body Battery chưa dùng: dữ liệu đồng bộ chưa có.
- **Lời khuyên theo mức (Quy tắc app, T77, Penn duyệt 2026-12-19).** Thẻ Mức sẵn sàng có một câu khuyên chọn theo mức và bài hôm nay (bài nặng, bài nhẹ, hoặc không có bài). Cao: bài nặng thì tập đúng bài; bài nhẹ thì giữ đúng cường độ nhẹ; không có bài thì tập được như dự định. Vừa: bài nặng thì khởi động kỹ, thấy nặng hơn bình thường thì giữ pace ở đầu chậm của dải hoặc rút ngắn phần chính; bài nhẹ hoặc không có bài thì giữ nhẹ đúng mức. "Bài nặng" lấy theo cờ `hard` của bài hôm nay, kể cả bài test mốc; lời nhắc tạo đề xuất chỉ hiện khi được tạo đề xuất (bài test mốc thì không). Thấp: bài nặng thì nên đổi thành chạy nhẹ hoặc nghỉ (kèm lời nhắc tạo đề xuất khi được phép); không có bài nặng thì chạy nhẹ ngắn hoặc nghỉ. Chưa đủ dữ liệu: tập theo plan, nghe cơ thể, đeo đồng hồ khi ngủ thêm vài đêm. Mỗi tín hiệu đang gắn cờ có thêm một dòng "Ảnh hưởng tới bạn" kèm mức bằng chứng: HRV thấp (Nghiên cứu: Vesterinen 2016), nhịp tim nghỉ cao (Quy tắc app, bằng chứng chưa thống nhất; nhắc nghỉ nếu kèm đau họng hay sốt), ngủ thiếu (Nghiên cứu: Fullagar 2015). Câu khuyên là chữ cố định, không có con số, không đổi plan; plan chỉ đổi khi người dùng tạo và duyệt đề xuất.

## 6. Tỉ lệ tải 7 ngày / 28 ngày (ACWR)

- Chỉ dùng để **theo dõi xu hướng**. Không dùng làm ngưỡng an toàn và không dùng để chặn plan.
- Lý do: Impellizzeri và cộng sự (2020, 2021) chỉ ra các vấn đề về phương pháp và đề nghị bỏ ACWR làm mô hình dự báo chấn thương.
- Giao diện không được ghi "vùng an toàn 0,8–1,3". Thay bằng "chỉ để theo dõi xu hướng tải".
- **Chỉ số bổ sung (AI đề xuất theo tài liệu khoa học, Penn cho phép 2026-12-18; T64):**
  - *Độ khó từng ngày:* tổng tải session-RPE (RPE × số phút, Foster và cộng sự 2001) của các buổi chạy đã qua trong ngày. Buổi chưa check-in RPE không cộng và được đánh dấu "chưa có RPE". Heatmap 5 tuần (tuần này và 4 tuần trước, tuần bắt đầu thứ Hai). Ô tô đậm theo tỉ lệ với ngày tải cao nhất trong khung; không có ngưỡng "nặng/nhẹ" cố định. "Tuần nặng nhất" là tuần có tổng tải lớn nhất. Không ước tính RPE cho bài sắp tới. Mức bằng chứng: session-RPE là nghiên cứu (Foster 2001); khung 5 tuần, cách tô đậm và "tuần nặng nhất" là quy tắc app (hai tuần bằng tổng lấy tuần sớm hơn; tải ngày làm tròn tới đơn vị trước khi so).
  - *VO2 max:* chỉ hiển thị số VO2 max chạy bộ Garmin ước tính (qua intervals.icu, trường `vo2max`). App không tự tính và không dùng số này để đổi pace hay plan. Mỗi tuần lấy số đo cuối cùng, xem 6 tuần (quy tắc app). Số ngoài 10–100 bị bỏ.
  - *Dải HRV bình thường:* μ ± 0,5σ của ln(HRV) trong 60 ngày trước hôm nay, cần ít nhất 14 đêm, đúng như mục mức sẵn sàng ở §5.
  - *Chưa làm (AI quyết, Penn xem lại):* đường "lộ trình" tới mục tiêu cần thời gian mục tiêu, nhưng plan chỉ có mức mục tiêu, không có thời gian. Nhập tay điểm Training Readiness của Garmin để so: điểm này là công thức đóng của Garmin, không có cách so có căn cứ.

## 7. Bộ kiểm tra plan (validator)

Chạy sau mỗi lần tạo plan, sửa plan, nhận đề xuất từ AI và đổi lịch. Plan chỉ hiện nút "Duyệt" khi mọi quy tắc **Chặn** đều đạt.

| Mã | Kiểm tra | Mức | Bằng chứng |
|---|---|---|---|
| V01 | Đủ dữ liệu bắt buộc ở mục 1.1, và dữ liệu còn trong hạn dùng | Chặn | Quy tắc app |
| V02 | Mốc thành tích hợp lệ theo mục 2.2, hoặc plan có buổi test (tuần 1; chế độ Cơ bản: tuần 1 hoặc 2, §1.3) | Chặn | Quy tắc app |
| V03 | Mốc tính tăng km là trung bình 4 tuần, không phải tuần cao nhất | Chặn | Quy tắc app |
| V04 | Không có cửa sổ 2 tuần nào tăng từ 30% trở lên | Chặn | Nghiên cứu (Nielsen 2014) |
| V05 | Ít nhất 75% thời gian chạy ở vùng nhẹ, tính từng tuần | Chặn | Nghiên cứu (Stöggl & Sperlich 2015) |
| V06 | Không tuần nào có hơn 3 bài nặng | Chặn | Quy tắc app (tham khảo Stöggl & Sperlich 2015: 2 buổi đủ tạo thích nghi) |
| V07 | Hai bài nặng cách nhau ít nhất 48 giờ | Chặn | Quy tắc app |
| V08 | Gym chân không rơi vào 48 giờ trước bài nặng | Chặn | Quy tắc app |
| V09 | Độ dài taper và mức giảm khối lượng đúng theo cự ly | Chặn | Nghiên cứu (Bosquet 2007; Wang 2023) |
| V10 | Mọi buổi nằm trong ngày rảnh và thời gian rảnh của người dùng. Ngoại lệ (T78, Penn duyệt 2026-12-19): buổi người dùng tự dời (ngày khác ngày engine xếp ban đầu) sang ngày ngoài lịch tập không bị chặn, chỉ dùng trần phút lớn nhất trong lịch rảnh; giao diện cảnh báo khi dời. Buổi engine tự xếp vẫn phải nằm trong ngày rảnh | Chặn | Quy tắc app |
| V11 | Mọi dải pace và nhịp tim truy được về vùng tập ở mục 2 | Chặn | Quy tắc app (Daniels, Friel) |
| V12 | Mục tiêu không dùng phần tiến bộ vượt trần ở mục 3.4 | Chặn | Quy tắc app |
| V13 | Tính lại từ `inputs_snapshot` ra plan giống hệt plan đã lưu | Chặn | Quy tắc app |
| V14 | Mỗi buổi: pace T không quá 10% km tuần, pace I không quá 8% km tuần (Daniels) | Chặn | Quy tắc app (nguồn Daniels) |
| V15 | Mỗi buổi có `purpose` và `trace` đầy đủ (mục 10) | Chặn | Quy tắc app |

**Quy tắc app** (T16, Penn duyệt 2026-12-10):

- Bộ kiểm tra tính lại mọi con số từ plan và snapshot, không tin các cờ bộ sinh tự ghi.
- **Bài nặng** (V06, V07): buổi có đoạn T, I, test hết sức, M hoặc HM, hoặc chạy dài (buổi chạy dài hay rơi vào ngày chạy dài) trên 90 phút. Strides không tính. **Race** cũng tính là mốc nặng cho V07.
- **V01** kiểm từng nhóm dòng ở mục 1.1 (race, lịch sử tập, mốc, nhịp tim, lịch sống, gym, chấn thương, PAR-Q+) với trạng thái có / thiếu / quá hạn; nhóm không được báo coi là thiếu. Dự báo nhiệt thiếu hoặc quá hạn đều không chặn: giao diện hiện "Cần cập nhật", mục tiêu ghi `RACE_FORECAST_UNKNOWN` và `HEAT_NOT_APPLIED` (mục 1.1, 3.5; T11, Penn duyệt 2026-12-11). V01 xét theo nhánh: nhánh chờ mốc (`benchmark_pending`) và chỉ chạy E (`easy_only`) không đòi mốc; PAR-Q+ có câu "Có" thì không đòi HRmax hoặc LTHR, vẫn đòi nhịp tim nghỉ. Khi xem trước hoặc lưu bản sửa một bài của plan đang áp dụng, V01 chỉ miễn trạng thái quá hạn của mốc thành tích, ghi rõ mốc quá hạn được miễn, và pace vẫn tính từ mốc trong snapshot gốc; tạo, import hoặc kích hoạt plan thì mốc quá hạn vẫn chặn (T51, Penn duyệt 2026-12-12). Khi chưa kiểm được dữ liệu thì V01 không đạt.
- **V13:** plan lưu bằng phiên bản engine khác bản hiện tại thì không đạt (`ENGINE_VERSION_CHANGED`), giao diện gợi ý tạo lại plan.
- **V04** dùng km quy đổi đủ tuần, cửa sổ đầu lấy mốc V03 làm tròn xuống tới mét (mục 4.1). Tuần không có ngày rảnh nào dùng km mục tiêu quy đổi đủ tuần do bộ sinh ghi. **V09** giữ 40–59% khối lượng so với mốc taper của mục 4.1; chưa có tuần thường nào trước taper thì mốc taper là mốc V03. **V14:** đoạn T hoặc I không có số mét thì không đạt. **V12** dùng trần của mục 3.4 với số tuần chất lượng không vượt số tuần thường của plan.
- Hai mục Cảnh báo của mục 4 (tuần hồi phục; chạy dài) chưa có mã V.

Kết quả từng mã kiểm tra được hiện trên màn "Kiểm tra plan", gồm giá trị thực, ngưỡng, nguồn và mức độ bằng chứng:
- **Nghiên cứu:** có nghiên cứu hoặc phân tích tổng hợp trực tiếp;
- **Còn tranh luận:** có nghiên cứu nhưng giới khoa học chưa thống nhất;
- **Quy tắc app:** quy tắc thận trọng của app, chưa có nghiên cứu trực tiếp.

## 8. Kiểm thử

- **Bộ dữ liệu mẫu cố định (golden fixtures):** ít nhất 12 hồ sơ mẫu (người mới, chạy 30 km/tuần, chạy 60 km/tuần, có chấn thương, Crazy mode 7, 22 và 42 ngày, marathon thiếu chạy dài…), mỗi hồ sơ có plan kỳ vọng. Đổi quy tắc mà plan khác đi thì phải cập nhật fixture và tăng `ENGINE_VERSION`.
- **Kiểm thử thuộc tính (property-based):** sinh ngẫu nhiên hồ sơ đầu vào **chỉ trong test** để kiểm tra rằng mọi plan đều qua V01–V15. Ngẫu nhiên chỉ được dùng trong test, không được có trong code sinh plan.
- **Kiểm thử tất định:** chạy mỗi fixture 2 lần và so khớp từng byte.

## 9. Nguồn

- Riegel PS. Athletic records and human endurance. American Scientist, 1981.
- Vickers AJ, Vertosick EA. An empirical study of race times in recreational endurance runners. BMC Sports Science, Medicine and Rehabilitation, 2016. https://doi.org/10.1186/s13102-016-0052-y (Model 1 lấy từ Additional file 1, "Formulae for Prediction Models"; Codex trích và Claude đối chiếu câu chính trên PMC5000509, 2026-12-08).
- Fokkema T và cộng sự. Training for a (half-)marathon: Training volume and longest endurance run related to performance and running injuries. Scand J Med Sci Sports, 2020. https://doi.org/10.1111/sms.13725 (tham khảo, không dùng số).
- Nikolaidis PT, Knechtle B. Predictors of half-marathon performance in male recreational athletes. EXCLI Journal, 2023. https://doi.org/10.17179/excli2023-6198 (tham khảo, không dùng số).
- Daniels J. Daniels' Running Formula, 4th ed. Human Kinetics (hệ VDOT; % HRmax của E/M/T đã đối chiếu nguyên văn 2026-12-08).
- Daniels J, Gilbert J. Oxygen Power: Performance Tables for Distance Runners. 1979 (công thức sinh bảng VDOT). Chưa đọc được bản gốc; 8 hệ số đã đối chiếu với nguồn thứ cấp: bằng sáng chế US 9,478,149 B2, cột 54 (trích Daniels J. Conditioning for Distance Running — The Scientific Aspects, 1978), và khớp VDOT O2 trong ±0,05 ở 30 điểm.
- VDOT O2, máy tính VDOT chính thức của Daniels. https://vdoto2.com/calculator (31 điểm, truy cập 2026-12-07).
- Friel J. Quick Guide to Setting Zones. TrainingPeaks (© 2009). https://www.trainingpeaks.com/learn/articles/joe-friel-s-quick-guide-to-setting-zones/ (vùng nhịp tim chạy theo %LTHR, cách test LTHR 30 phút).
- Frandsen JSB và cộng sự. How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study. Br J Sports Med, 2025;59(17):1203–1210. https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110 (588.071 buổi chạy theo dõi 18 tháng; nguy cơ chấn thương do quá tải tăng khi một buổi dài hơn quá 10% so với buổi dài nhất 30 ngày trước. Đối chiếu tóm tắt và thông cáo, 2026-12-19).
- Nielsen RO và cộng sự. Excessive progression in weekly running distance and risk of running-related injuries. JOSPT, 2014.
- Stöggl TL, Sperlich B. The training intensity distribution among well-trained and elite endurance athletes. Frontiers in Physiology, 2015. https://doi.org/10.3389/fphys.2015.00295
- Bosquet L và cộng sự. Effects of tapering on performance: a meta-analysis. Med Sci Sports Exerc, 2007. https://pubmed.ncbi.nlm.nih.gov/17762369/
- Wang Z và cộng sự. Effects of tapering on performance in endurance athletes: a systematic review and meta-analysis. PLoS One, 2023. https://pubmed.ncbi.nlm.nih.gov/37163550/
- Ely MR và cộng sự. Impact of weather on marathon-running performance. Med Sci Sports Exerc, 2007.
- El Helou N và cộng sự. Impact of environmental parameters on marathon running performance. PLoS One, 2012;7(5):e37407. https://doi.org/10.1371/journal.pone.0037407 (Supplementary Table S3).
- Racinais S và cộng sự. Effect of heat and heat acclimatization on cycling time trial performance and pacing. Med Sci Sports Exerc, 2015;47(3).
- Vesterinen V và cộng sự. Individual endurance training prescription with heart rate variability. Med Sci Sports Exerc, 2016. https://pubmed.ncbi.nlm.nih.gov/26909534/
- Fullagar HH và cộng sự. Sleep and athletic performance: the effects of sleep loss on exercise performance, and physiological and cognitive responses to exercise. Sports Med, 2015;45(2):161–186. https://pubmed.ncbi.nlm.nih.gov/25315456/
- Blagrove RC và cộng sự. Effects of strength training on the physiological determinants of middle- and long-distance running performance: a systematic review. Sports Medicine, 2018. https://doi.org/10.1007/s40279-017-0835-7
- Impellizzeri FM và cộng sự. What role do chronic workloads play in the acute to chronic workload ratio? Sports Medicine, 2021. https://doi.org/10.1007/s40279-020-01378-6
- Warburton DER và cộng sự. PAR-Q+ (Physical Activity Readiness Questionnaire for Everyone).

## 10. Truy vết công thức cho từng buổi

Mỗi buổi tập lưu một `trace`, hiện trên app ở mục "Vì sao có bài này và số lấy từ đâu". `trace` gồm:

- `purpose`: năng lực buổi này nhắm tới, ví dụ ngưỡng lactate, VO2max, sức bền, hồi phục. Chọn từ một danh sách cố định, không viết tự do.
- `pace_source`: mốc thành tích, VDOT tra được, vùng pace, và mức nới nhiệt nếu có. Ví dụ: `test 5K 21:05 (19/12) → VDOT 46,8 → T 4:25–4:32`.
- `hr_source`: HRmax hoặc LTHR, tỉ lệ phần trăm và dải nhịp tim.
- `volume_rule`: phần trăm km tuần của phần chạy chất lượng và ngưỡng áp dụng (V14).
- `placement`: khoảng cách tới bài nặng trước và sau, tới gym chân (V07, V08).
- `rules`: danh sách mã quy tắc đã kiểm tra buổi này.

Toàn bộ `trace` do code sinh. Giao diện hiện đúng các giá trị này, không qua AI viết lại.

## 11. Đánh giá sau buổi chạy

### 11.1 Thứ tự xử lý
1. **Lấy file FIT** từ Garmin và ghép với buổi kế hoạch cùng ngày theo loại bài và thời lượng.
2. **Tính chỉ số bằng code** (mục 11.2). Mỗi chỉ số lưu kèm công thức, đầu vào và phiên bản.
3. **So với kế hoạch** (mục 11.3).
4. **Gắn bối cảnh cá nhân:** giấc ngủ và HRV đêm trước, buổi gym gần nhất, check-in RPE, PB, mức trung bình 8 tuần của chính người dùng.
5. **AI viết nhận xét** từ bộ số liệu trên, theo quy trình kiểm chứng ở mục 11.4.
6. **Cập nhật plan nếu cần:** chỉ tạo đề xuất, chạy bộ kiểm tra ở mục 7, rồi chờ duyệt.

### 11.2 Chỉ số và công thức

| Chỉ số | Công thức | Mức bằng chứng |
|---|---|---|
| Pace, nhịp tim, cadence từng km và từng rep | Từ file FIT, tách theo lap của bài | Dữ liệu đo |
| Tải buổi tập (session-RPE) | RPE cả buổi (0–10) × số phút. RPE hỏi sau buổi chạy khoảng 30 phút | Nghiên cứu (Foster 2001; Haddad 2017) |
| Thời gian ở từng vùng nhịp tim | Theo HRmax hoặc LTHR đo được | Dữ liệu đo |
| Trôi nhịp tim (HR drift) | Với chạy đều trên 40 phút: so tỉ lệ pace/nhịp tim nửa đầu và nửa sau, tính bằng % | Có cơ sở sinh lý (Coyle & González-Alonso 2001); ngưỡng diễn giải là quy tắc app |
| Nhiệt | Mốc dùng thời gian đo được (mục 3.3). Thời gian đích dự kiến theo nhiệt ngày đua tính theo mục 3.5 | Quy tắc app, đối chiếu VDOT O2 |
| So với chính mình | Nhịp tim ở cùng dải pace (±5 s/km), so với trung bình 8 tuần, cần ít nhất 4 buổi để so | Quy tắc app |
| Chênh lệch dưới mức dao động thường ngày | Nếu chênh lệch nhỏ hơn độ lệch chuẩn của chính người đó trong 8 tuần thì ghi "chưa kết luận" | Quy tắc app |

### 11.3 So với kế hoạch
Mỗi bài kế hoạch có danh sách tiêu chí đo được, ví dụ: pace rep nằm trong dải, km đầu không nhanh hơn X, nhịp tim nửa sau từ Y, điều kiện test. Mỗi tiêu chí trả về **Đạt**, **Gắn cờ** hoặc **Không đạt**, kèm giá trị thực.

Không gộp thành một "điểm tổng". Một điểm tổng sẽ che mất lý do và không có cơ sở khoa học để chọn trọng số.

### 11.4 Kiểm chứng nhận xét của AI
- **Đầu vào cho AI:** chỉ gồm số liệu buổi này, 8 tuần gần nhất, hồ sơ lập plan và kết quả mục 11.2–11.3. Không gửi vị trí GPS.
- **Đầu ra:** AI trả về JSON, mỗi nhận định có dạng `{ text, evidence: [{ metric_id, value }], kind }`. Trong đó `kind` là `quan_sat`, `goi_y` hoặc `du_doan`.
- **Bước kiểm (do code làm):**
  1. Mỗi `metric_id` phải tồn tại trong bộ chỉ số của buổi.
  2. Mỗi `value` phải khớp giá trị đã tính, sai số cho phép ±1 đơn vị hiển thị.
  3. Mọi con số xuất hiện trong `text` phải có trong `evidence`.
  4. `kind = du_doan` bị loại, trừ khi dự đoán lấy từ công thức của app (mục 3).
  5. Gợi ý thay đổi bài tập không được hiện như lời khuyên trực tiếp mà phải đi qua quy trình đề xuất ở mục 7.
- **Hiện ra:** chỉ những nhận định qua được bước kiểm, kèm các số liệu dẫn chứng. Nhận định bị loại vẫn được hiện kèm lý do, để người dùng thấy app đã lọc gì.
- **Lưu lại:** prompt, phiên bản mô hình, đầu ra gốc và kết quả kiểm, để xem lại khi cần.

## 12. Nguồn bổ sung

- Foster C và cộng sự. A new approach to monitoring exercise training. J Strength Cond Res, 2001. https://pubmed.ncbi.nlm.nih.gov/11708692/
- Haddad M và cộng sự. Session-RPE method for training load monitoring: validity, ecological usefulness, and influencing factors. Frontiers in Neuroscience, 2017. https://doi.org/10.3389/fnins.2017.00612
- Coyle EF, González-Alonso J. Cardiovascular drift during prolonged exercise: new perspectives. Exercise and Sport Sciences Reviews, 2001.
