import {
  WORKOUT_PUSH_DAYS,
  type WorkoutPushError,
  type WorkoutPushItem,
  type WorkoutPushOverview,
} from '@run-planner/contracts';
import { shortDate } from './crazy-format';
import { planDateMs, PLAN_DAY_MS } from './format';

const time = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
});

const reasons: Record<WorkoutPushError, string> = {
  unauthorized: 'intervals.icu từ chối API key. Cần kết nối lại rồi bấm Gửi lại.',
  rate_limited: 'intervals.icu đang giới hạn số lần gửi.',
  network: 'Không nhận được phản hồi từ intervals.icu.',
  rejected: 'intervals.icu không nhận nội dung bài này.',
  invalid_response: 'Phản hồi của intervals.icu không như mong đợi.',
  invalid_workout: 'App không đọc được cấu trúc bài đã lưu.',
};

export interface PushText {
  readonly tone: 'good' | 'neutral' | 'err';
  readonly title: string;
  readonly detail?: string;
  readonly retry: boolean;
}

/** Câu chữ cho trạng thái gửi của một bài. "Đã gửi" không có nghĩa là bài đã tới đồng hồ. */
export function pushText(overview: WorkoutPushOverview, item: WorkoutPushItem): PushText {
  if (item.status === 'sent')
    return {
      tone: 'good',
      title: 'Đã gửi lên intervals.icu',
      detail: item.at ? `Lúc ${time.format(new Date(item.at))}.` : undefined,
      retry: false,
    };
  if (!overview.connected)
    return { tone: 'neutral', title: 'Chưa kết nối intervals.icu', retry: false };
  if (item.status === 'error')
    return {
      tone: 'err',
      title: 'Chưa gửi được lên intervals.icu',
      detail: item.error ? reasons[item.error] : undefined,
      retry: true,
    };
  if (item.status === 'sending')
    return { tone: 'neutral', title: 'Đang gửi lên intervals.icu', retry: false };
  const opensMs = planDateMs(item.date) - (WORKOUT_PUSH_DAYS - 1) * PLAN_DAY_MS;
  if (opensMs > planDateMs(overview.today))
    return {
      tone: 'neutral',
      title: 'Chưa tới lượt gửi',
      detail: `App gửi lên intervals.icu từ ${shortDate(new Date(opensMs).toISOString().slice(0, 10))}.`,
      retry: false,
    };
  return {
    tone: 'neutral',
    title: 'Chờ gửi lên intervals.icu',
    detail: item.error ? `${reasons[item.error]} App sẽ tự thử lại.` : undefined,
    retry: false,
  };
}
