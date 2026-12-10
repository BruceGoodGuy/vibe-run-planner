# T09 · Trường intervals.icu trình duyệt lượt 2

Đối chiếu ngày 2026-12-10 từ tài liệu công khai. Bảng ghi trường do API công bố và cách ánh xạ đề xuất cho mức A. Quyền truy cập và nguồn từng giá trị trên tài khoản Penn còn cần xác nhận. [OpenAPI intervals.icu](https://intervals.icu/api/v1/docs)

## Activity

`GET /api/v1/athlete/{id}/activities` nhận `oldest`, `newest` theo giờ địa phương và có `limit`. API trả danh sách mới trước. Nếu dùng `fields`, trường null có thể vắng. Tài liệu không mô tả cursor của endpoint này. Đề xuất chia theo cửa sổ ngày, đọc chồng tại biên và khử trùng theo ID. Chốt khoảng đọc chồng để bắt buổi từ đồng hồ tải lên muộn. Nếu chạm giới hạn ngay ở cửa sổ nhỏ nhất, báo lỗi và giữ mốc thay vì nhận một trang có thể bị cắt. [OpenAPI](https://intervals.icu/api/v1/docs)

| Khái niệm | Trường | Đơn vị hoặc múi giờ | Khi thiếu hoặc sai |
|---|---|---|---|
| Khoá activity | `id` | Chuỗi định danh của intervals.icu | Báo bản ghi không hợp lệ nếu thiếu ID trên activity đầy đủ. Bản ghi rút gọn cần nhận diện riêng. |
| Nguồn activity | `source`, ví dụ `GARMIN_CONNECT` hay `UPLOAD` | Enum nguồn | Cần xác minh nguồn trước khi gắn nhãn Garmin. |
| Môn | `type` | Chuỗi, ví dụ `Run` hoặc `Ride` | Cần giá trị từ nguồn. |
| Bắt đầu | `start_date` | ISO-8601 UTC, chuẩn hoá sang UTC có mili giây khi lưu | Báo bản ghi không hợp lệ. |
| Ngày hoạt động | `start_date_local` | ISO-8601 địa phương, lấy phần ngày sau khi kiểm tra | Báo bản ghi không hợp lệ nếu ngày địa phương vắng. |
| Cự ly | `icu_distance` | Mét. Tài liệu mô hình khuyến nghị dùng trường này. | Giữ số 0 nếu API trả 0 cho môn phù hợp. Cần duyệt trước khi dùng `distance` làm dự phòng. |
| Thời lượng | `moving_time`, `elapsed_time` | Giây di chuyển và giây từ lúc bắt đầu đến lúc kết thúc | Đề xuất dùng `moving_time` cho bản tóm tắt và giữ `elapsed_time` riêng khi cần. Trường thiếu không thay thế bằng trường kia. |
| HRmax trong 12 tháng | Ứng viên `max_heartrate` của từng activity | bpm | Còn thiếu nguồn đã xác minh. Giá trị cần kèm bằng chứng bài hết sức theo spec §1.1. `max_hr` trong cài đặt môn là giá trị cấu hình. |

Đối chiếu trường và đơn vị với [OpenAPI](https://intervals.icu/api/v1/docs) và [mô hình dữ liệu do intervals.icu công bố](https://forum.intervals.icu/t/server-side-data-model-for-scripts/25781/16).

## FIT gốc

| Khái niệm | Endpoint hoặc trường | Đơn vị hoặc múi giờ | Khi thiếu hoặc sai |
|---|---|---|---|
| Loại file gốc | `file_type` | Đuôi file, ví dụ `fit` | Để trống tham chiếu FIT nếu API xác nhận không có FIT gốc. |
| Dữ liệu file | `GET /api/v1/activity/{id}/file` | File gốc được đóng gói gzip theo hướng dẫn API | Chỉ lưu khi có FIT gốc. Chặn redirect gửi kèm xác thực, giới hạn 10 MiB khi đọc và sau giải nén, đặt thời hạn. Với lỗi tải tạm thời, giữ mốc và thử lại. |

`GET /api/v1/activity/{id}/fit-file` cung cấp FIT do intervals.icu tạo. T09 cần byte FIT gốc sau khi mở lớp gzip. [OpenAPI](https://intervals.icu/api/v1/docs) · [Hướng dẫn tải file gốc](https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090)

## Wellness

`GET /api/v1/athlete/{id}/wellness` với `oldest` và `newest` là ngày lịch. Cần giới hạn khoảng đọc. [OpenAPI](https://intervals.icu/api/v1/docs)

| Khái niệm | Trường | Đơn vị hoặc múi giờ | Khi thiếu hoặc sai |
|---|---|---|---|
| Ngày đo | `id` | Ngày lịch địa phương `YYYY-MM-DD` | Báo bản ghi không hợp lệ. `updated` chỉ là thời điểm cập nhật. |
| Thời lượng ngủ | `sleepSecs` | Giây | Để thiếu nếu null hoặc vắng. Giữ giá trị đã lưu khi chạy lại. |
| HRV | `hrv` | rMSSD theo mili giây, schema cho phép phần lẻ | Cần xác nhận đây là giá trị qua đêm từ nguồn của Penn và chốt độ chính xác khi lưu. Giữ thiếu nếu chưa có bằng chứng. `hrvSDNN` là phép đo riêng. |
| Nhịp tim nghỉ | `restingHR` | bpm | Để thiếu nếu null hoặc vắng. Giữ giá trị đã lưu khi chạy lại. |

Đối chiếu trường với [OpenAPI](https://intervals.icu/api/v1/docs) và [mô hình Wellness](https://forum.intervals.icu/t/server-side-data-model-for-scripts/25781/16).

## Quyền truy cập cần chốt

- OpenAPI công bố Basic Auth với tên người dùng cố định `API_KEY` và API key cá nhân. Nhà phát triển intervals.icu xác nhận sẽ giới hạn việc lấy activity Garmin qua API của họ, còn wellness ở thời điểm trao đổi chưa ngã ngũ. Một báo cáo ngày 5/12 cho biết dữ liệu ngủ của tài khoản đó từng thiếu trong khi HRV và nhịp tim nghỉ vẫn về. [Xác thực OpenAPI](https://intervals.icu/api/v1/docs) · [Trao đổi về Garmin](https://forum.intervals.icu/t/api-access-to-intervals-icu/609/883) · [Báo cáo về giấc ngủ](https://forum.intervals.icu/t/garmin-sleep-stopped-syncing-since-dec-4-other-wellness-data-still-syncing/134078)
- Garmin hiện công bố Personal API dùng khoá tự tạo cho dữ liệu của chính người dùng, gồm activity JSON, FIT và health JSON. Nếu chọn đổi nguồn, cần một lượt duyệt mapping của Garmin và xác nhận cửa sổ lịch sử trước khi nối vào phần điều phối. [Trang chương trình Garmin](https://developer.garmin.com/gc-developer-program/overview/) · [FAQ Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-faq)
