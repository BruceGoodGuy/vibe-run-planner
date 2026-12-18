import { WorkoutSegmentSchema, type PushMessage } from '@run-planner/contracts';
import type { NotificationWorkout } from '@run-planner/db';

const km = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export interface MessageInput {
  /** Giờ địa phương (Việt Nam), 0–23. */
  readonly hour: number;
  readonly workout: NotificationWorkout | null;
  /** Buổi chạy gần nhất chưa check-in, trong 24 giờ qua. */
  readonly pendingCheckin: { readonly id: string } | null;
  readonly badge: number;
}

/** Nhắc bài buổi sáng gửi 6:00; trong khung này thông báo nói về bài hôm nay. */
const MORNING = { from: 5, to: 10 };

function describeWorkout(workout: NotificationWorkout): string {
  let structure: unknown = null;
  try {
    structure = JSON.parse(workout.structure);
  } catch {
    // Dữ liệu hỏng: coi như bài có pace, chỉ hiện số đã lưu.
  }
  const segments = Array.isArray(structure)
    ? structure.map((segment) => WorkoutSegmentSchema.safeParse(segment))
    : [];
  const paced =
    segments.length === 0 ||
    segments.some((segment) => !segment.success || segment.data.target.method === 'pace');
  const distance = workout.distanceM === null ? null : `${km.format(workout.distanceM / 1000)} km`;
  const minutes = workout.durationS === null ? null : Math.floor(workout.durationS / 60);
  if (!paced && minutes !== null)
    return `Tối đa ${minutes} phút${distance ? ` hoặc ${distance}` : ''}.`;
  return [distance, minutes === null ? null : `khoảng ${minutes} phút`].filter(Boolean).join(' · ');
}

/**
 * Nội dung thông báo (T30). Push không kèm dữ liệu nên service worker hỏi lại máy chủ; nội dung chọn
 * theo giờ: buổi sáng nói bài hôm nay, lúc khác nhắc check-in buổi vừa chạy nếu có. Chỉ có tên bài
 * và con số đã tính sẵn, không có dữ liệu sức khoẻ.
 */
export function pushMessage({ hour, workout, pendingCheckin, badge }: MessageInput): PushMessage {
  const morning = hour >= MORNING.from && hour < MORNING.to;
  if (pendingCheckin && !(morning && workout))
    return {
      title: 'Chấm RPE buổi chạy vừa rồi',
      body: 'Mất chưa tới một phút. RPE và đau (nếu có) giúp plan các ngày tới sát với bạn hơn.',
      url: `/activities/${encodeURIComponent(pendingCheckin.id)}/checkin`,
      badge,
    };
  if (workout)
    return {
      title: `Hôm nay: ${workout.title}`.slice(0, 80),
      body: describeWorkout(workout).slice(0, 200),
      url: '/',
      badge,
    };
  return { title: 'Run Planner', body: 'Mở app để xem hôm nay.', url: '/', badge };
}
