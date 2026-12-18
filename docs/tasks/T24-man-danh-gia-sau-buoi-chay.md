# T24 · Màn Đánh giá sau buổi chạy

| | |
|---|---|
| Giai đoạn | M5 · Phân tích |
| Module | web/features/analysis |
| Phụ thuộc | T21, T22, T23 |
| Nhãn | — |
| Màn hình mẫu | [`MWorkout`](../../design/screens/MWorkout.html), [`Workout`](../../design/screens/Workout.html) |
| Spec | spec §11 |

## Mục tiêu
Màn đánh giá đầy đủ như canvas, trên iPhone và desktop.

## Phạm vi
- Hero, So với kế hoạch, Từng km, Chỉ số (mở xem công thức), Bối cảnh, Nhận xét AI (dẫn chứng, câu bị loại), Ảnh hưởng tới plan
- Nút xem đề xuất đổi pace

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Khớp canvas; axe sạch; mở/đóng công thức bằng bàn phím được
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- E2E trên cả 2 profile với dữ liệu mẫu Test 5K

## Ghi chú
_Agent điền khi làm: quyết định, câu hỏi đã hỏi và câu trả lời, việc phát sinh._

- 2026-12-18 Penn duyệt mọi plan, cho tự làm và merge khi CI xanh.
- API mới `GET /api/activities/:id`: buổi chạy, RPE mới nhất, snapshot phân tích V1 (T20/T21) và sức
  khoẻ ngày chạy. Snapshot bản khác thì trả `metrics: null`.
- Quyết định (AI): màn chỉ hiện số app đã có. Canvas có vài dòng app chưa tính nên chưa hiện: "quy
  đổi nếu trời mát" (spec §3.3 chỉ gắn cờ HOT, không quy đổi), gym gần nhất, PB 5K, nền HRV, VDOT và
  pace mới trong "Ảnh hưởng tới plan". Thẻ này hiện câu giải thích cho bài test.
- Nút "Xem đề xuất đổi pace" trỏ `/proposals`; màn đó làm ở T28.
- Vào màn: từ "Đã lưu check-in" bấm "Xem đánh giá buổi chạy"; thẻ nhận xét AI (T23) chuyển sang đây.
- Dữ liệu mẫu e2e: `POST /api/__test__/test-5k` tạo buổi "Test 5K hết sức" 21:18, 30°C, chạy qua bộ
  phân tích thật với FIT giả.
