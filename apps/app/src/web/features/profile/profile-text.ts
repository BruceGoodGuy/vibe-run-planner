import type {
  ProfileOptionalItem,
  ProfileRequiredItem,
  ProfileTemperatureItem,
} from '@run-planner/contracts';
import { formatPlanDate } from '../../lib/race-format';

type Item = ProfileRequiredItem | ProfileOptionalItem | ProfileTemperatureItem;

export const itemNames: Record<Item['code'], string> = {
  race: 'Cự ly, ngày giờ và tổng leo dốc',
  race_forecast: 'Nhiệt độ lúc xuất phát',
  weekly_km: 'Km mỗi tuần, 12 tuần',
  weekly_run_count: 'Số buổi chạy mỗi tuần',
  longest_run: 'Chạy dài nhất 4 tuần',
  benchmark: 'Mốc thành tích',
  heart_rate: 'HRmax đo được hoặc LTHR',
  resting_hr: 'Nhịp tim nghỉ',
  availability: 'Ngày chạy được, thời gian tối đa',
  gym: 'Lịch gym',
  pain: 'Đau hiện tại',
  injury: 'Chấn thương 6 tháng',
  par_q: 'Bảng câu hỏi sức khoẻ PAR-Q+',
  night_hrv: 'HRV ban đêm',
  sleep: 'Giấc ngủ',
  run_checkin: 'Cảm nhận sau buổi chạy',
  shoe_distance: 'Quãng đường của giày',
  personal_best: 'Thành tích cá nhân',
};

export const sources: Record<NonNullable<Item['source']>, string> = {
  penn: 'Bạn nhập',
  garmin: 'Garmin',
  garmin_checkin: 'Garmin + check-in',
  penn_confirmed: 'Penn xác nhận',
  weather_forecast: 'Dự báo thời tiết',
  climate_average: 'Trung bình khí hậu',
};

export const temperatureHelp =
  'Tra nhiệt độ trung bình của tháng diễn ra race tại địa điểm thi đấu nếu còn hơn 10 ngày. Trong 10 ngày cuối, cập nhật dự báo hằng ngày theo giờ xuất phát. Khi thiếu nguồn nhiệt, app chỉ bỏ qua phần hiệu chỉnh nhiệt.';

export const supplements: Record<Item['supplement'], string> = {
  enter_race: 'Nhập cự ly, ngày, giờ xuất phát và tổng leo dốc theo thông tin của ban tổ chức.',
  sync_garmin_history: 'Đồng bộ lịch sử Garmin qua intervals.icu.',
  record_benchmark:
    'Bổ sung mốc chạy hợp lệ. App chỉ xếp buổi test khi đủ dữ liệu khác và PAR-Q+ cho phép.',
  measure_hr_reference: 'Dùng HRmax đo được từ buổi chạy hết sức hoặc nhịp tim ngưỡng đã đo.',
  sync_resting_hr: 'Đeo đồng hồ để đo nhịp tim nghỉ rồi đồng bộ qua intervals.icu.',
  enter_availability: 'Nhập thời gian có thể chạy và chọn ngày chạy dài.',
  confirm_gym: 'Chọn các ngày tập chân và thân trên. Để trống nếu không tập gym.',
  confirm_pain: 'Xác nhận mức đau theo vị trí cho lượt lập plan này.',
  confirm_injuries: 'Xác nhận lịch sử chấn thương cho lượt lập plan này.',
  complete_par_q: 'Trả lời đủ bảy câu hỏi chung về sức khoẻ.',
  sync_night_hrv: 'Đồng bộ HRV đêm qua intervals.icu.',
  sync_sleep: 'Đồng bộ dữ liệu giấc ngủ qua intervals.icu.',
  add_run_checkin: 'Ghi cảm nhận sau buổi chạy.',
  enter_shoe_distance: 'Bổ sung quãng đường đã chạy theo từng đôi giày khi có dữ liệu.',
  enter_personal_best: 'Bổ sung kết quả race hoặc test đã đo.',
  refresh_race_temperature: temperatureHelp,
};

export function formatObservation(value: string) {
  if (value.length === 10) return formatPlanDate(value);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}
