# T14 · Sinh plan thường

## Hiểu task

Sinh bản nháp plan thường theo giai đoạn, tuần và buổi từ snapshot hồ sơ, race và lịch rảnh. Mỗi buổi có `purpose` và `trace`; cùng snapshot và phiên bản tạo cùng kết quả từng byte. T14 cung cấp lõi sinh plan. T16 kiểm V01–V15, T17 bổ sung golden fixtures và T26 nối màn MPlanWizard/MPlan.

## File sẽ tạo hoặc sửa

- `packages/contracts/src/plan.ts` và export — schema snapshot, tuần, buổi, trace và lỗi nghiệp vụ. Tái dùng kiểu ngày, cự ly và vùng tập hiện có.
- `packages/domain/src/plan/` và export domain — lập lịch tuần/giai đoạn, khối lượng, xếp buổi, taper và trace; thêm unit và property test. Dùng lại T12 cho mốc/VDOT/pace/HR và T13 cho mục tiêu.
- `apps/app/src/worker/modules/engine/` — khi cần, bọc use-case và đưa snapshot hợp lệ, ngày theo Clock và hash vào/ra đúng tầng. Giữ lõi domain thuần, không đọc đồng hồ, không I/O. Không triển khai màn T26 trong T14.
- Chỉ đổi `goal.ts`, `engine-version.ts` hoặc spec nếu Penn duyệt riêng quyết định có tác động tương ứng. Xác nhận trạng thái merge T13 và T33 trước khi chọn base triển khai.

## Nguồn và quy tắc

| Quy tắc trong spec                                                                                                   | Căn cứ và phần app phải chốt                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tăng dưới 30% trong cửa sổ 2 tuần                                                                                    | Nielsen 2014 là căn cứ trong spec. Cách tính với tuần cụt, tuần hồi phục và khi quay về tuần thường cần quy tắc app rõ ràng.                                                                                |
| ≥75% thời gian E; mặc định 2, tối đa 3 bài nặng                                                                      | Stöggl & Sperlich, Seiler là căn cứ phân bố cường độ và số buổi. Các ngưỡng kiểm cụ thể theo spec. Tính phút E kể cả khởi động/hạ nhiệt theo vùng thật.                                                     |
| Taper giảm 41–60%, giữ cường độ/tần suất                                                                             | Bosquet và Wang là căn cứ giảm khối lượng. Dải theo cự ly trong spec là 7–10 ngày 5K/10K, 10–14 ngày HM, 14–21 ngày marathon. Chọn chính xác bao nhiêu ngày, số phần trăm và tuần đối chiếu là quy tắc app. |
| T ≤10%, I ≤8% km tuần                                                                                                | Giới hạn từng buổi theo Daniels trong V14.                                                                                                                                                                  |
| Gym chân trước bài nặng và race                                                                                      | Blagrove là căn cứ duy trì tập sức mạnh. Khoảng cách 48 giờ và dừng gym chân nặng 7 ngày trước race là lịch app theo spec.                                                                                  |
| Trung bình 4 tuần, cách bài nặng ≥48 giờ, chạy dài >90 phút hoặc có pace race tính là nặng, nóng >28°C, trần tiến bộ | Quy tắc app. Hệ số ngày đua T33 chỉ dùng cho mục tiêu race. Hệ số nới pace tập và trần tiến bộ theo cự ly còn cần chốt.                                                                                     |
| Tuần hồi phục mỗi 3–4 tuần giảm 20–30%; chạy dài ≤30% km tuần trừ taper, HM ≤150 phút                                | Giá trị thực hành/cảnh báo trong spec. Vị trí tuần hồi phục, mức giảm cụ thể và cách phục hồi khối lượng là quyết định app.                                                                                 |

## Test

- Unit cho phân giai đoạn, trung bình 4 tuần, cửa sổ tăng km, phút E, taper, lịch ngày rảnh/gym, giới hạn thời lượng, purpose và trace.
- Property cùng snapshot cho kết quả byte giống nhau, lịch sắp ổn định, giới hạn ngày rảnh và khoảng cách bài nặng. Ca biên mốc quá hạn, PAR-Q+, tuần cụt, lịch không khả thi và lý do lỗi có cấu trúc.
- Chạy kiểm repo và E2E hiện hữu. Kiểm V01–V15 trên engine hoàn chỉnh tại T16 và golden 12 hồ sơ tại T17; fixture T14 dùng dữ liệu TypeScript có kiểu. Science review đối chiếu nguồn và quy tắc đã duyệt.

## Rủi ro và điểm chưa rõ

- Thiếu quy tắc đã duyệt cho chọn giai đoạn/mẫu bài, tuần cụt, quay lại sau hồi phục và cách tính taper khi race nằm giữa tuần. Thứ tự xếp phải có tiêu chí phân xử cố định.
- Khi lịch bất khả thi, ưu tiên giảm bài nặng hoặc trả lý do thay vì phá điều kiện chặn. PAR-Q+ dương theo spec chỉ cho phép plan nhẹ.
- T13 đang ghi `review` trong tracker cục bộ. T11, T16, T17 và T26 hoàn thiện lần lượt đầu vào thực, validator, golden và màn hình. Không đánh dấu các tiêu chí tích hợp đó trước khi phụ thuộc sẵn sàng.

## Cần Penn cho phép

- Duyệt bảng quy tắc app chưa chốt và xin phép riêng nếu sửa spec, `ENGINE_VERSION` hoặc golden fixtures. Phạm vi lõi hiện không cần thêm thư viện, migration, secret hay binding.

## Câu hỏi cho Penn

1. Chốt trần tiến bộ plan thường cho từng cự ly chưa? **Mặc định:** dùng 0 giây và `PROGRESS_RULE_PENDING` cho tới khi Penn duyệt bảng; không suy từ canvas.
2. Chọn giai đoạn, mẫu bài và taper thế nào? **Mặc định:** trình bảng theo cự ly và số tuần trước khi code; dành taper trước, dùng đầu ngắn của dải tương ứng và mức giảm 50% từ tuần thường gần nhất, tính race riêng.
3. Xử lý tuần cụt, hồi phục hoặc lịch không đủ chỗ? **Mặc định:** dùng tuần lịch địa phương, xác định tuần cụt rõ, giữ biên tăng đã duyệt, ưu tiên giảm số bài nặng hoặc trả lý do.
4. Mốc hết hạn, PAR-Q+ và ngày tập nóng xử lý ra sao? **Mặc định:** báo cần buổi test theo V02, chỉ plan nhẹ khi PAR-Q+ dương; chờ hệ số pace tập được duyệt trước khi bật nới pace.
5. Duyệt phạm vi tích hợp ban đầu chứ? **Mặc định:** lõi và wrapper nguồn giả, nối dữ liệu thật/màn hình tại T11/T26, chốt tiêu chí tích hợp ở T16/T17.
