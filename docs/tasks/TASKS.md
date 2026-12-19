# Danh sách task

Trạng thái: `todo` → `doing` → `review` (đã mở PR) → `done` (đã merge). Chỉ `/task` và `/status` sửa bảng này.

| ID | Task | Giai đoạn | Phụ thuộc | Nhãn | Trạng thái |
|---|---|---|---|---|---|
| T01 | [Dựng monorepo và công cụ](T01-dung-monorepo-va-cong-cu.md) | M0 · Nền tảng | — | — | done |
| T02 | [Package `ui`: design system](T02-package-ui-design-system.md) | M0 · Nền tảng | T01 | ui | done |
| T03 | [Vỏ PWA](T03-vo-pwa.md) | M0 · Nền tảng | T02 | pwa | done |
| T04 | [CI/CD trên GitHub Actions](T04-ci-cd-tren-github-actions.md) | M0 · Nền tảng | T01 | security | done |
| T05 | [Nền bảo mật cho Worker](T05-nen-bao-mat-cho-worker.md) | M0 · Nền tảng | T01 | security | done |
| T06 | [Đăng nhập bằng passkey](T06-dang-nhap-bang-passkey.md) | M1 · Đăng nhập | T05, T08 | security | done |
| T07 | [Mã khôi phục, Turnstile, nhật ký đăng nhập](T07-ma-khoi-phuc-turnstile-nhat-ky-dang-nhap.md) | M1 · Đăng nhập | T06 | security | done |
| T08 | [Schema D1 và repository](T08-schema-d1-va-repository.md) | M2 · Dữ liệu | T01 | — | done |
| T09 | [Kéo dữ liệu Garmin theo lịch](T09-keo-du-lieu-garmin-theo-lich.md) | M2 · Dữ liệu | T08, T05 | security | done |
| T10 | [Đọc file FIT](T10-doc-file-fit.md) | M2 · Dữ liệu | T09 | security | done |
| T11 | [Dữ liệu lập plan và cổng chặn](T11-du-lieu-lap-plan-va-cong-chan.md) | M2 · Dữ liệu | T08, T09 | science | done |
| T12 | [VDOT và vùng tập](T12-vdot-va-vung-tap.md) | M3 · Engine | T01 | science | done |
| T13 | [Đặt mục tiêu ba mức](T13-dat-muc-tieu-ba-muc.md) | M3 · Engine | T12 | science | done |
| T14 | [Sinh plan thường](T14-sinh-plan-thuong.md) | M3 · Engine | T12, T13 | science | done |
| T15 | [Crazy mode](T15-crazy-mode.md) | M3 · Engine | T14 | science | done |
| T16 | [Bộ kiểm tra V01–V15 và màn Kiểm tra plan](T16-bo-kiem-tra-v01-v15-va-man-kiem-tra-plan.md) | M3 · Engine | T14 | science | done |
| T17 | [Golden fixtures và test tất định](T17-golden-fixtures-va-test-tat-dinh.md) | M3 · Engine | T15, T16 | science | done |
| T18 | [Đẩy bài lên intervals.icu](T18-day-bai-len-intervals-icu.md) | M4 · Đồng bộ | T14, T09 | security | done |
| T19 | [Đổi lịch tuần](T19-doi-lich-tuan.md) | M4 · Đồng bộ | T18, T16 | — | done |
| T20 | [Chỉ số sau buổi chạy](T20-chi-so-sau-buoi-chay.md) | M5 · Phân tích | T10, T12 | science | done |
| T21 | [So với kế hoạch](T21-so-voi-ke-hoach.md) | M5 · Phân tích | T20, T14 | science | done |
| T22 | [Check-in sau buổi chạy](T22-check-in-sau-buoi-chay.md) | M5 · Phân tích | T21 | — | done |
| T23 | [Nhận xét AI có kiểm chứng](T23-nhan-xet-ai-co-kiem-chung.md) | M5 · Phân tích | T20, T21 | science security | done |
| T24 | [Màn Đánh giá sau buổi chạy](T24-man-danh-gia-sau-buoi-chay.md) | M5 · Phân tích | T21, T22, T23 | — | done |
| T25 | [Hôm nay và mức sẵn sàng](T25-hom-nay-va-muc-san-sang.md) | M6 · Màn hình | T11, T18, T20 | science | done |
| T26 | [Plan: xem, tạo, import, sửa bài](T26-plan-xem-tao-import-sua-bai.md) | M6 · Màn hình | T16, T15 | — | done |
| T27 | [Chỉ số và Đánh giá plan](T27-chi-so-va-danh-gia-plan.md) | M6 · Màn hình | T20 | science | done |
| T28 | [Hộp thư đề xuất](T28-hop-thu-de-xuat.md) | M6 · Màn hình | T16, T23 | — | done |
| T29 | [Cài đặt, bảo mật, kết nối](T29-cai-dat-bao-mat-ket-noi.md) | M6 · Màn hình | T07, T09, T18 | security | done |
| T30 | [Web Push](T30-web-push.md) | M7 · Hoàn thiện | T03, T25 | pwa security | done |
| T31 | [Hàng đợi offline](T31-hang-doi-offline.md) | M7 · Hoàn thiện | T03, T22 | pwa | done |
| T32 | [Rà soát và phát hành 1.0](T32-ra-soat-va-phat-hanh-1-0.md) | M7 · Hoàn thiện | T24, T25, T26, T27, T28, T29, T30, T31 | security pwa science | review |
| T33 | [Hiệu chỉnh nhiệt theo mô hình Daniels](T33-hieu-chinh-nhiet-theo-daniels.md) | M3 · Engine | T12 | science | done |
| T34 | [Harness dùng chung: luật, đồng bộ, ghi chú bàn giao](T34-harness-dung-chung.md) | M0 · Nền tảng | T01 | — | done |
| T35 | [Guard và quyền cho Codex](T35-guard-va-quyen-cho-codex.md) | M0 · Nền tảng | T34 | security | done |
| T36 | [Siết harness sau review T33](T36-siet-harness-sau-t33.md) | M0 · Nền tảng | T35 | — | done |
| T37 | [CI kiểm dung lượng file nhị phân](T37-ci-kiem-dung-luong-nhi-phan.md) | M0 · Nền tảng | T36 | security | done |
| T47 | [Harness để Codex làm trọn task](T47-harness-codex-lam-tron-task.md) | M0 · Nền tảng | T35, T36 | security | done |
| T48 | [Test harness không ghi vào repo thật khi chạy trong git hook](T48-test-git-tach-repo-that.md) | M0 · Nền tảng | T34, T35 | security | done |
| T49 | [Chặn `.dev.vars` lọt vào bản build](T49-chan-dev-vars-trong-ban-build.md) | M0 · Nền tảng | T05 | security | done |
| T50 | [Cache trình duyệt cho file tĩnh](T50-cache-trinh-duyet-file-tinh.md) | M7 · Hoàn thiện | T03, T05 | pwa security | done |
| T51 | [Miễn hạn mốc thành tích khi chỉ sửa bài](T51-mien-han-moc-khi-sua-bai.md) | M6 · Màn hình | T26 | science | done |
| T52 | [Nền giao diện mới](T52-nen-giao-dien-moi.md) | M8 · Giao diện mới | T26 | ui | done |
| T53 | [Component chung theo Figma](T53-component-chung-moi.md) | M8 · Giao diện mới | T52 | ui | done |
| T54 | [Khung app, đăng nhập và cài đặt bảo mật](T54-khung-app-va-dang-nhap.md) | M8 · Giao diện mới | T53 | ui security | done |
| T55 | [Màn Plan: danh sách, chi tiết, kiểm tra, nhập, sửa bài](T55-man-plan-moi.md) | M8 · Giao diện mới | T53 | ui | done |
| T56 | [Tạo plan 4 bước và dữ liệu lập plan](T56-tao-plan-moi.md) | M8 · Giao diện mới | T53 | ui | done |
| T57 | [Crazy mode theo giao diện mới](T57-crazy-mode-moi.md) | M8 · Giao diện mới | T53 | ui | done |
| T58 | [Rút ngắn vòng kiểm](T58-rut-ngan-vong-kiem.md) | M0 · Nền tảng | T05 | security | done |
| T59 | [Chế độ lập plan cơ bản và nâng cao](T59-che-do-co-ban-va-nang-cao.md) | M8 · Giao diện mới | T11, T56 | science | done |
| T60 | [Tổng leo dốc của đường đua không bắt buộc](T60-leo-doc-duong-dua-khong-bat-buoc.md) | M8 · Giao diện mới | T11, T56 | — | done |
| T61 | [Ổn định e2e sửa bài](T61-on-dinh-e2e-sua-bai.md) | M0 · Nền tảng | — | — | done |
| T62 | [Đồng bộ buổi chạy theo lịch và lưu lỗi đồng bộ](T62-dong-bo-hoat-dong-theo-lich.md) | M4 · Đồng bộ | T29 | security | done |
| T64 | [Chỉ số bổ sung: VO2 max, heatmap độ khó, lộ trình](T64-chi-so-bo-sung.md) | M6 · Màn hình | T27 | science | done |
| T65 | [Điểm sẵn sàng và đề xuất đổi bài theo HRV](T65-diem-san-sang-va-de-xuat-hrv.md) | M6 · Màn hình | T25, T28 | science | done |
| T66 | [Trực quan hoá màn Hôm nay và Chỉ số](T66-truc-quan-hoa.md) | M8 · Giao diện mới | T64, T65 | ui | done |
| T67 | [Lịch sử chạy và chi tiết buổi chạy có biểu đồ, đường chạy](T67-lich-su-chay-chi-tiet.md) | M8 · Giao diện mới | T62, T66 | ui security | done |
| T68 | [Sửa kẹt ở Dữ liệu lập plan và trang bị thu nhỏ trên iPhone](T68-sua-ket-lap-plan.md) | M8 · Giao diện mới | T59, T64, T66 | ui | done |
| T69 | [Lưu file FIT gốc vào R2](T69-luu-fit-r2.md) | M8 · Giao diện mới | T62, T67 | security | done |
| T70 | [Chọn buổi hết sức trong danh sách thay vì gõ mã](T70-chon-buoi-het-suc.md) | M8 · Giao diện mới | T67, T68 | ui | done |
| T71 | [Giữ lượt lập plan và sửa mất nút lưu plan Crazy](T71-sua-ket-duyet-plan.md) | M8 · Giao diện mới | T59, T68 | ui | done |
| T72 | [Gọi thẳng OpenAI khi chưa có AI Gateway](T72-openai-truc-tiep.md) | M8 · Giao diện mới | T23 | security | done |
| T73 | [Huỷ và xoá plan, gỡ bài khỏi intervals.icu](T73-huy-xoa-plan.md) | M8 · Giao diện mới | T18, T19 | security | done |
| T74 | [Tên bài trên lịch có tên plan và from0](T74-ten-bai-from0.md) | M8 · Giao diện mới | T18 | — | done |
| T75 | [Chạy dài không ngắn hơn chạy nhẹ khi plan chưa có pace](T75-chia-km-chua-co-pace.md) | M8 · Giao diện mới | T14 | science | done |
| T76 | [Sửa engine theo kiểm định khoa học T32](T76-sua-plan-theo-kiem-dinh.md) | M8 · Giao diện mới | T32, T75 | science | done |
| T77 | [Lời khuyên dễ hiểu cho mức sẵn sàng](T77-loi-khuyen-san-sang.md) | M8 · Giao diện mới | T65 | science, ui | review |
| T78 | [Dời bài sang ngày ngoài lịch tập](T78-doi-ngay-ngoai-lich.md) | M8 · Giao diện mới | T19 | science, ui | review |

## Việc còn mở cần xác nhận trước khi code
- [ ] Các trường Garmin Personal API thực sự trả về (T09)
- [ ] Cú pháp workout text của intervals.icu (T18)
- [ ] Lên gói Workers Paid trước khi nối giải mã FIT vào cron (T10 đo 23–36 ms CPU, gói Free trần 10 ms; T20)
- [x] Nhà cung cấp email cho thông báo dùng mã khôi phục (T07): Resend
