# T12 · VDOT và vùng tập

| | |
|---|---|
| Giai đoạn | M3 · Engine |
| Module | domain |
| Phụ thuộc | T01 |
| Nhãn | `science` |
| Màn hình mẫu | — |
| Spec | spec §2 |

## Mục tiêu
Từ một mốc thành tích ra VDOT và các vùng pace E/M/T/I/R; từ HRmax/LTHR ra vùng nhịp tim.

## Phạm vi
- Bảng VDOT Daniels dạng hằng số, có test so với bảng gốc tại ít nhất 20 điểm
- Quy mốc về điều kiện chuẩn (nhiệt, leo dốc) theo bảng hiệu chỉnh của app
- Hàm kiểm điều kiện mốc hợp lệ (spec §2.2) trả về danh sách cờ

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [x] Hàm thuần, không I/O; cùng đầu vào ra cùng kết quả
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test bảng VDOT
- Unit test hiệu chỉnh và cờ hợp lệ

## Ghi chú
_Claude điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

### Câu hỏi và trả lời (2026-12-07, Penn chấp nhận đề xuất)
1. Bảng VDOT: **app tự tính từ công thức Daniels & Gilbert (1979)** bằng `scripts/generate-vdot-table.mjs`, lưu hằng số; không chép bảng của sách (repo public). Dải VDOT 30–85. Penn cung cấp ~20 điểm từ sách để test so độc lập.
2. Cự ly không chuẩn: chỉ nhận 3K/5K/10K/15K/HM/M, cự ly khác trả lỗi `UNSUPPORTED_DISTANCE` (không dùng `Math.exp` khi chạy).
3. VDOT lẻ: nội suy tuyến tính giữa hai hàng, làm tròn 1 chữ số. Pace làm tròn tới giây; đầu nhanh của dải làm tròn lên (chậm hơn).
4. Dải T/M/I/R: từ pace ở VDOT tới pace ở VDOT − 1.
5. Leo dốc: chặn theo §2.2 (≥ 30 m mỗi 5 km), bỏ phần "hiệu chỉnh leo dốc" ở §2.1; sửa `docs/plan-engine-spec.md` cho khớp (Penn duyệt).
6. Bảng hiệu chỉnh nhiệt: Claude đề xuất bảng suy từ Ely 2007 / El Helou 2012, Penn duyệt rồi ghi vào spec §3.3.
7. Vùng nhịp tim: Claude trình hai bảng (Daniels %HRmax, Friel %LTHR) kèm nguồn để Penn chọn; có cả hai thì ưu tiên LTHR.
8. Thiếu dữ liệu: thiếu cả RPE lẫn HR nửa sau thì `block`; thiếu giấc ngủ thì `warn`.
9. Tạo `ENGINE_VERSION` trong T12.
10. `fast-check`: hoãn tới T14.

### Quyết định khi làm (2026-12-07)
- Công thức nằm ở `packages/domain/src/vdot/daniels-gilbert.ts`, chỉ script sinh bảng và test được import (luật dependency-cruiser `vdot-formula-only-for-generator`). Script sinh ở `scripts/` gốc repo vì `domain-is-pure` cấm `node:fs` trong `packages/domain`.
- Mở rộng câu 8 cho các điều kiện khác (cần Penn xác nhận khi duyệt PR): điều kiện bắt buộc của §2.2 (leo dốc, GPS) thiếu số liệu thì `block`; điều kiện "dùng được nhưng gắn cờ" (nhiệt, giấc ngủ, gym chân) thiếu số liệu thì `warn`. Thêm cờ `IN_FUTURE` (ngày sau `today`) và `TOO_SHORT`/`STALE` theo §1.1.
- Nguồn đối chiếu VDOT và pace tập (Penn không có sách): **VDOT O2 (vdoto2.com)**, máy tính chính thức của Daniels. Trang chặn truy cập tự động (403) nên Penn nhập tay và gửi ảnh chụp; test ghi nguồn "VDOT O2, truy cập ngày …".
- Nhiệt nóng hơn tối ưu quá 20°C: ngoại suy bậc hai `L₂₀ + a·(Δ² − 400)`, `a` = độ dốc theo Δ² của đoạn 15→20°C, gắn cờ `extrapolated`, trần 32°C (Penn duyệt 2026-12-07). Không khớp parabol qua gốc cho cả bảng vì số liệu tăng nhanh hơn Δ², khớp toàn bảng sẽ đánh giá thấp phần nóng.
- Số liệu VDOT O2: 31 điểm (23 ban đầu + 8 điểm 5K ở VDOT 28,5–37,4 do Penn bổ sung), lưu ở `packages/domain/src/vdot/vdot-o2-data.ts`. Công thức khớp VDOT của trang trong ±0,05; app (nội suy bảng rồi làm tròn) lệch tối đa 0,1 ở 3 điểm (10K 40:00, 15K 50:00, 5K 26:30); thời gian tương đương lệch < 0,3%.
- Pace tập: từ VDOT 40 dùng % VO2max khớp từ VDOT O2 (E 62,1–70,15%, T 88%, I 97,25%); dưới 40 nội suy giữa các điểm VDOT O2. M = pace marathon tương đương, R = I − 15 s/km (đúng ở cả 31 điểm). Lệch trang ≤ 2 s/km. Lưu ý: test pace so với chính số liệu dùng để khớp, nên là kiểm tra độ khớp, không phải kiểm độc lập.
- Vùng HR Daniels (%HRmax) chưa đối chiếu được nguồn (VDOT O2 không hiện); science-checker xét.
- Việc chuyển sang task sau (code-reviewer T12): (1) chưa có Zod schema trong `contracts` cho `BenchmarkCandidate`/`Performance`/input HR — domain throw `RangeError` với dữ liệu hỏng, tầng route (T11/T13) phải parse bằng Zod trước; (2) script sinh bảng cần Node ≥ 22.18 (chạy thẳng `.ts`) trong khi `engines.node` là `>=22.12` — cần Penn duyệt nếu nâng.

### Quyết định sau science-checker (Penn duyệt 2026-12-07)
- Hiệu chỉnh nhiệt chỉ áp cho mốc từ HM; mốc 3K–15K dùng thời gian thật, nóng thì gắn cờ `HOT` (`applied: false`).
- Vùng HR Daniels giữ, gắn `unverifiedSource: true` ("Quy tắc app (theo Daniels, chưa đối chiếu)"); vùng I `gradeByHr: false`, I/R luôn chấm theo pace.
- Sửa spec: §2.1 (quyết định trên, khe vùng, bản chất test pace), §3.3, §4, §9 (thêm nguồn), §11.2 (Ely → El Helou).
- Xác nhận quy tắc thiếu dữ liệu (câu 8 mở rộng).
- Còn mở cho task sau: chọn nhóm El Helou theo tốc độ đã hiệu chỉnh (lặp) — spec ghi rõ đang dùng tốc độ chưa hiệu chỉnh; nhãn mức bằng chứng (§7) đưa vào task UI/validator; bộ điểm VDOT O2 giữ riêng để kiểm pace độc lập (tuỳ chọn).
- science-checker lần 2: KHỚP SPEC. Câu hỏi mở cho Penn khi duyệt PR: mốc HM chạy ở 20–28°C vẫn bị hiệu chỉnh từ nhiệt độ tối ưu (~4–7°C), có thể tăng VDOT vài đơn vị (Q3 ở 26°C giảm ~19% thời gian, ước tính). Hướng: giữ, hoặc đặt trần/chỉ hiệu chỉnh trên 28°C.

### Rà soát nguồn lần 2 (Penn yêu cầu 2026-12-08)
- Đã đối chiếu nguồn gốc: Table S3 (tải lại DOCX, khớp mọi số), mô hình bậc hai và dải nhiệt 1,7–25,2°C (bài báo), vùng Friel (bài của Friel trên TrainingPeaks), VDOT O2 là máy tính chính thức của Daniels.
- Sửa sai: bỏ câu "người chạy chậm bị nhiệt ảnh hưởng nhiều hơn" (tác giả kết luận ngược lại); cờ `extrapolated` bật từ 25,2°C (mức cao nhất thực đo), không chờ tới tối ưu + 20°C.
- Thêm bảng nữ và tham số bắt buộc `heatReference` (`men` | `women`), không mặc định (Penn duyệt, thiết kế cho nhiều người dùng). `normalizeForHeat(perf, { temperatureC, heatReference })`. Trường hồ sơ chuyển sang T11.
- Còn chờ: Codex đối chiếu 5 mốc VDOT O2 (tab Training/Equivalent) và tìm câu gốc của sách Daniels cho % HRmax.
- Đính chính: R = I − 15 s/km chỉ thấy trong dữ liệu VDOT O2, chưa thấy Daniels nêu; code và spec không gán cho Daniels.

### Kết quả kiểm chứng bằng Codex (2026-12-08)
- Daniels' Running Formula bản 4: E 65–79, **M 80–89** (trước ghi nhầm 80–90), T 88–92 (cho vận động viên tập tốt) % HRmax. Sách **không** cho % HRmax của I/R → bỏ vùng HR I; thay cờ `gradeByHr`/`unverifiedSource` bằng `condition: 'WELL_TRAINED_ONLY'` cho T.
- Hệ số Daniels & Gilbert: khớp cả 8 số với bằng sáng chế US 9,478,149 B2 (nguồn thứ cấp).
- VDOT O2: Codex bị Cloudflare chặn, chưa xác nhận được 31 điểm; chờ Penn tự chụp.
- Bản PDF sách Codex dùng là bản đăng trên một site không chính thức, nên repo chỉ trích tên sách và bản in, không ghi link.
- VDOT O2 đã xác nhận (2026-12-08): Penn chụp tab Training cho 5K 20:00 / 27:00 / 32:00 (VDOT 49,8 / 35,0 / 28,5). Cả 15 số E/M/T/I/R khớp `vdot-o2-data.ts`.
- **Ngoại lệ (Penn duyệt 2026-12-08):** sửa lỗi e2e `SQLITE_BUSY` có từ T05 ngay trong PR T12. Nguyên nhân: dev server và `vite preview` dùng chung `.wrangler/state`, SQLite của binding mô phỏng bị khoá khi test chạy song song. Sửa: `vite preview` dùng `.wrangler/state-preview` (`apps/app/vite.config.ts`). Kiểm: 10 lần `pnpm test:e2e` liên tiếp đều 80/80.

### Quyết định hiệu chỉnh nhiệt (Penn 2026-12-08, sau khi research)
- Không hiệu chỉnh nhiệt cho mốc ở mọi cự ly; mốc nóng dùng thời gian thật, > 28°C gắn cờ `HOT`, > 32°C chặn. Lý do và nguồn ở spec §3.3 (hiệu ứng liên tục từ tối ưu, nhưng dữ liệu El Helou là người chưa quen nóng; quen nóng giảm mạnh tác động).
- `normalizeForHeat` và bảng El Helou giữ trong code nhưng không export khỏi `@run-planner/domain`.
- Bước sau: T33 dùng mô hình nhiệt của Daniels (VDOT O2 có ô Temperature trong Advanced Features, Penn chụp xác nhận).
