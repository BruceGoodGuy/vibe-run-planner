# T32 · Rà soát và phát hành 1.0

| | |
|---|---|
| Giai đoạn | M7 · Hoàn thiện |
| Module | repo |
| Phụ thuộc | T24, T25, T26, T27, T28, T29, T30, T31 |
| Nhãn | `security`, `pwa`, `science` |
| Màn hình mẫu | Tất cả |
| Spec | Tất cả |

## Mục tiêu
Sẵn sàng dùng hằng ngày.

## Phạm vi
- Chạy toàn bộ test, quét bảo mật, `science-checker` toàn engine
- Rà accessibility mọi màn; thử trên iPhone thật (Penn làm theo checklist)
- Kiểm tra hiệu năng: tải lần đầu < 200 KB JS gzip cho màn Hôm nay
- Viết `docs/RUNBOOK.md`: xử lý lỗi sync, xoay secret, khôi phục

## Ngoài phạm vi
- Không có

## Tiêu chí nghiệm thu
- [ ] Mọi checklist xanh; Penn xác nhận trên iPhone (checklist bên dưới)
- [x] `pnpm check` và `pnpm test:e2e` xanh (e2e đầy đủ trên CI)
- [x] Qua `security-reviewer` và `science-checker` (science-checker: lệch spec, chuyển sang T76)

## Test bắt buộc
- Toàn bộ

## Ghi chú
### Penn giao ngày 2026-12-19
"Thực hiện t32 một cách nghiêm túc, hướng đến trải nghiệm người dùng. Test chi tiết plan và so sánh nó với khoa học coi plan đã hợp lý chưa". Penn đã cho phép làm tuần tự không cần hỏi và merge khi CI xanh, security PASS.

### Hiệu năng
- Trước: màn Hôm nay tải 259 KB JS gzip trong một file.
- Sau: tải lười (`React.lazy`) mọi màn trừ Đăng nhập và Hôm nay (`apps/app/src/web/app/lazy-screens.ts`). Khai báo `sideEffects` trong `apps/app/package.json`, vì nếu không thì barrel của các feature kéo mọi màn vào file chính. Lúc tải lần đầu còn khoảng 190 KB gzip.
- `scripts/check-bundle-size.mjs` chạy trong `check:build`: đỏ khi JS mà `index.html` nạp vượt 200 KB gzip.
- Phần còn lại chủ yếu là react-dom, zod và base-ui.
- Màn tải lười hiện "Đang tải…" trong lúc chờ. Focus chờ tiêu đề của màn mới hiện ra (tối đa 10 giây) rồi mới đặt, để trình đọc màn hình vẫn đọc tiêu đề sau khi chuyển màn.
- Nạp chunk lỗi (mất mạng trước khi service worker cài xong, hoặc chunk cũ sau bản mới) thì hiện "Không tải được màn này" kèm nút "Tải lại", thay vì màn trắng. Chuyển sang tab khác thì thử nạp lại. Mục này do security-reviewer nêu (Low), có test e2e trong `pwa.spec.ts`.

### security-reviewer
PASS, 3 mục Low: thêm màn lỗi khi nạp chunk (đã sửa), RUNBOOK thiếu `TURNSTILE_SITE_KEY` (đã sửa), quét công cụ ở máy không chạy được (CI chạy gitleaks, osv-scanner, semgrep).

### Accessibility
- Mọi màn có e2e chạy axe trên hai profile; không có vi phạm nghiêm trọng.
- Sửa test T30 để kiểm trạng thái chính xác: "Đang tắt" từng khớp luôn nhãn nút "Đang tắt…".

### Khoa học
- Báo cáo: `docs/reviews/2026-12-plan-science-audit.md`. Sáu hồ sơ; điểm đạt là 80/20, mức tăng 10%, tuần hồi phục, taper, bài nặng cách 48 giờ.
- Sáu vấn đề cần sửa spec, gom vào T76 (`todo`, chờ Penn duyệt).

### Runbook
`docs/RUNBOOK.md`: kiểm tra nhanh, lỗi đồng bộ, thông báo đẩy, xoay secret, mất quyền truy cập, khôi phục D1, rollback.

### Checklist trên iPhone (Penn làm)
1. Safari mở app › Chia sẻ › Thêm vào Màn hình chính. Mở từ biểu tượng: không có thanh địa chỉ, thanh tab không đè lên vạch Home.
2. Đăng nhập bằng Face ID (passkey).
3. Hôm nay hiện trong vòng khoảng 2 giây khi dùng 4G.
4. Chuyển qua cả năm tab: mỗi màn hiện "Đang tải…" rất ngắn hoặc không hiện, không có màn trắng.
5. Bật VoiceOver: chuyển tab thì VoiceOver đọc tiêu đề màn mới.
6. Cài đặt › Thông báo › Bật thông báo: iOS hỏi quyền, sau đó ghi "Đang bật". Sáng hôm sau có bài thì nhận nhắc lúc 6:00.
7. Bật chế độ máy bay, mở app: vẫn xem được Hôm nay và plan. Check-in khi offline được gửi lại khi có mạng.
8. Cỡ chữ lớn (Cài đặt › Màn hình › Cỡ chữ): chữ không bị cắt, nút vẫn bấm được.
9. Chế độ tối: mọi màn đọc rõ.
10. Lập plan mới theo luồng cơ bản, duyệt, thấy bài trên lịch intervals.icu và đồng hồ Garmin.
11. Chạy một buổi, đồng bộ: buổi chạy hiện trong app, có bản đồ, và có thẻ check-in.
12. Cài đặt › Bảo mật › Mã khôi phục: đã tạo và cất bộ mã ở nơi an toàn.

### Ghi lại cho lần sau
- Ở máy, `recovery.spec` và `recovery-csp.spec` đỏ vì sandbox không tới được `challenges.cloudflare.com` (Turnstile trả 503). `pwa.spec` "vùng an toàn" đỏ vì profile cục bộ có tên khác. Cả ba xanh trên CI.
