# T77 · Lời khuyên dễ hiểu cho mức sẵn sàng

| | |
|---|---|
| Giai đoạn | M8 · Giao diện mới |
| Module | domain/insights, web/features/insights |
| Phụ thuộc | T65 |
| Nhãn | science, ui |
| Màn hình mẫu | Today |
| Spec | §5 |

## Mục tiêu
Thẻ "Mức sẵn sàng" nói rõ hôm nay nên tập thế nào và từng chỉ số đang ảnh hưởng gì tới người dùng, bên cạnh phần minh bạch số liệu đã có.

## Phạm vi
- Hàm thuần `readinessAdvice(readiness, today)` trong `packages/domain`: chọn lời khuyên theo mức và bài hôm nay (nặng, nhẹ, không có bài), và danh sách tín hiệu đang gắn cờ.
- Bảng chữ tiếng Việt ở web, thẻ `ReadinessCard` hiện câu khuyên và vùng "Ảnh hưởng tới bạn" kèm mức bằng chứng.
- Spec §5 thêm mục "Lời khuyên theo mức", thêm Fullagar 2015 vào nguồn.

## Ngoài phạm vi
- Không đổi plan, không thêm con số mới, không đổi DB, không thêm thư viện.

## Tiêu chí nghiệm thu
- [x] Có câu khuyên cho mọi tổ hợp mức × bài hôm nay, kể cả "Chưa đủ dữ liệu"
- [x] Mỗi tín hiệu gắn cờ có một dòng ảnh hưởng kèm mức bằng chứng
- [x] `pnpm check` và e2e liên quan xanh
- [x] Qua `security-reviewer` và `science-checker`

## Test bắt buộc
- Unit test domain cho bảng chọn lời khuyên và thứ tự tín hiệu.
- E2E `insights.spec.ts`: các mức Vừa, Thấp có bài nặng, Cao có bài nhẹ, chưa đủ dữ liệu; axe.

## Ghi chú
### Penn duyệt ngày 2026-12-19
"Duyệt" plan T77, gồm các câu khuyên, các dòng ảnh hưởng và việc sửa `docs/plan-engine-spec.md` §5.

### Soát
- `security-reviewer`: PASS, 2 mục Low (ngày nghỉ dùng chung lời khuyên với "không có bài"; máy thiếu công cụ quét, dựa vào CI).
- `science-checker`: khớp spec, không lỗi chặn. Đã sửa theo góp ý: spec ghi thêm Cao/Vừa khi không có bài, bài test mốc tính là bài nặng, lời nhắc nghỉ khi đau họng hay sốt; câu HRV và giấc ngủ viết mềm hơn ("có thể").
