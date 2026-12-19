# Runbook vận hành Run Planner

Tài liệu cho Penn khi app gặp sự cố. Mọi lệnh `wrangler` dưới đây Penn tự chạy ở máy mình, trong thư mục `apps/app`. Agent không deploy, không đặt secret và không đọc `.dev.vars`.

## 1. Kiểm tra nhanh

| Câu hỏi | Cách xem |
|---|---|
| Worker còn chạy không? | Mở `https://<tên miền>/api/health`. Trả `200` kèm phiên bản là còn chạy |
| Bản nào đang chạy? | Cloudflare › Workers › run-planner › Deployments; hoặc trường `version` của `/api/health` |
| Lỗi gì vừa xảy ra? | `pnpm exec wrangler tail` rồi thao tác lại trên app. Log là JSON một dòng, có `requestId` và `event`, không có token hay dữ liệu sức khoẻ |
| Kết nối intervals.icu ra sao? | App › Cài đặt › Kết nối: hai dòng gửi bài và đọc buổi chạy, kèm lỗi gần nhất |

Log `misconfigured` nghĩa là thiếu hoặc sai một biến môi trường bắt buộc. Log chỉ ghi tên biến, không ghi giá trị.

## 2. Đồng bộ với intervals.icu

Cron chạy 30 phút một lần. Mỗi lượt gửi bài trong 14 ngày tới, thử lại bài lỗi, rồi kéo buổi chạy và sức khoẻ mới.

| Triệu chứng ở Cài đặt › Kết nối | Nguyên nhân | Cách xử lý |
|---|---|---|
| "intervals.icu từ chối API key." | Key hết hạn hoặc bị đổi | Tạo key mới ở intervals.icu (Settings › Developer), đặt lại secret `INTERVALS_API_KEY` (mục 4), rồi bấm "Gửi lại bài lỗi" và "Đồng bộ lại" |
| "intervals.icu đang giới hạn số lần…" | Gọi quá nhiều | Chờ lượt cron sau; không cần làm gì |
| "Không nhận được phản hồi từ intervals.icu." | intervals.icu hoặc mạng lỗi | Chờ lượt sau. Kéo dài quá một ngày thì kiểm trang trạng thái của intervals.icu |
| Bài không lên đồng hồ dù đã gửi | Garmin chưa đồng bộ với intervals.icu | Kiểm kết nối Garmin trong intervals.icu; mở Garmin Connect để đồng bộ đồng hồ |
| Buổi chạy mới không hiện trong app | Garmin chưa đẩy lên intervals.icu | Mở Garmin Connect; trong app bấm "Đồng bộ lại" |

Huỷ plan khi key bị từ chối: các bài đã gửi chưa gỡ được, nên plan không xoá được cho tới khi key hợp lệ.

## 3. Thông báo đẩy không đến

1. Cài đặt › Thông báo phải ghi "Đang bật". Nếu ghi "Chưa bật trên máy chủ" thì thiếu khoá VAPID (mục 4).
2. iPhone phải mở app từ biểu tượng trên màn hình chính (iOS 16.4 trở lên). Mở trong Safari không nhận được thông báo.
3. Cài đặt của iPhone › Thông báo › Run Planner phải cho phép.
4. Nhắc bài chỉ gửi lúc 6:00 sáng khi hôm nay có bài chưa chạy. Nhắc check-in chỉ gửi khi lượt kéo dữ liệu thấy buổi chạy mới.
5. Vẫn không có: tắt rồi bật lại thông báo trong app để tạo đăng ký mới. Máy chủ xoá đăng ký sau 5 lần gửi lỗi liên tiếp.

## 4. Secret

Đặt hoặc thay bằng `pnpm exec wrangler secret put <TÊN>`, dán giá trị khi được hỏi. Không dán secret vào chat hay commit. Thay xong thì request kế tiếp dùng giá trị mới, không cần deploy lại.

| Secret | Dùng cho | Khi thay |
|---|---|---|
| `SETUP_TOKEN` | Tạo passkey đầu tiên | Xoá sau khi thiết lập: `wrangler secret delete SETUP_TOKEN` |
| `INTERVALS_API_KEY` | Gửi bài, kéo buổi chạy | Không mất dữ liệu |
| `AI_API_KEY`, `AI_PROVIDER`, `AI_GATEWAY_*` | Nhận xét AI | Không mất dữ liệu. `AI_PROVIDER` dạng `openai/gpt-4.1-mini`; sai định dạng thì AI tắt |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Thông báo đẩy | Tạo bằng `node scripts/generate-vapid-keys.mjs`. Đổi khoá thì mọi máy phải bật lại thông báo |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET`, `IP_HASH_KEY` | Chống dò mã khôi phục | Thiếu một trong ba thì luồng khôi phục tắt |
| `RESEND_API_KEY`, `MAIL_FROM`, `MAIL_TO` | Email báo khi dùng mã khôi phục | Thiếu thì vẫn khôi phục được, nhật ký bảo mật ghi `email_failed` |

Nghi lộ secret: thay ngay theo bảng trên, rồi thu hồi key cũ ở dịch vụ cấp key (intervals.icu, OpenAI, Resend, Cloudflare Turnstile).

## 5. Mất quyền truy cập

| Tình huống | Cách xử lý |
|---|---|
| Mất một máy | Đăng nhập trên máy khác › Cài đặt › Phiên đăng nhập › thu hồi phiên của máy mất; Passkey › xoá passkey của máy đó |
| Mất mọi passkey | Mở `/recovery`, nhập một mã khôi phục chưa dùng. Sau đó tạo passkey mới và tạo bộ mã mới |
| Mất cả passkey và mã khôi phục | App không có đường vào thứ ba. Cần xoá người dùng trong D1 bằng tay rồi thiết lập lại với `SETUP_TOKEN` mới: mất toàn bộ dữ liệu của tài khoản. Cất mã khôi phục ở nơi an toàn để tránh tình huống này |

## 6. Dữ liệu và bản phát hành

- **Khôi phục D1:** D1 Time Travel giữ lịch sử 30 ngày. Xem mốc bằng `pnpm exec wrangler d1 time-travel info DB`, khôi phục bằng `pnpm exec wrangler d1 time-travel restore DB --timestamp=<ISO-8601>`. Mọi thay đổi sau mốc đó mất. Chụp mốc hiện tại trước khi khôi phục để quay lại được.
- **File FIT** nằm trong R2 `fit-storage`. Mất file thì buổi chạy vẫn còn, chỉ thiếu bản đồ và chi tiết.
- **Bản deploy lỗi:** CI deploy khi merge vào `main`. Quay lại bản trước ở Cloudflare › Workers › Deployments (Rollback) hoặc `pnpm exec wrangler rollback`. Rollback không đảo migration D1: nếu bản lỗi có migration, khôi phục D1 theo mốc trước lúc deploy.
- **Migration lỗi khi deploy:** job `D1 migrations` của CI đỏ và Worker cũ vẫn chạy. Sửa migration trong một task mới, không sửa file migration đã áp dụng.

## 7. Engine và plan

- Plan đã lưu giữ phiên bản engine lúc tạo (`engineVersion`). Engine đổi luật thì plan cũ không tự đổi: huỷ plan rồi tạo lại để dùng luật mới.
- Số liệu plan sai so với spec: ghi lại tên plan, tuần và buổi, mở task mới. Không sửa tay dữ liệu plan trong D1.
