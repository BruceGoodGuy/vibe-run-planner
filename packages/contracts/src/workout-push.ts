import { z } from 'zod';
import { LocalDateSchema } from './local-date';
import type { WorkoutSegmentSchema } from './plan';

/** Gửi bài tới intervals.icu (T18). Cửa sổ tính cả hôm nay. */
export const WORKOUT_PUSH_DAYS = 14;
export const WORKOUT_PUSH_MAX_ATTEMPTS = 5;

/** `unauthorized`: key bị từ chối. `rejected`: intervals.icu không nhận nội dung bài. */
export const WorkoutPushErrorSchema = z.enum([
  'unauthorized',
  'rate_limited',
  'network',
  'rejected',
  'invalid_response',
  'invalid_workout',
]);
export const WORKOUT_PUSH_STATUSES = ['pending', 'sending', 'sent', 'error'] as const;

export const WorkoutPushItemSchema = z.strictObject({
  workoutId: z.uuid(),
  date: LocalDateSchema,
  status: z.enum(WORKOUT_PUSH_STATUSES),
  /** Lỗi của lần gửi gần nhất. Bài `pending` vẫn có thể mang lỗi và chờ thử lại. */
  error: WorkoutPushErrorSchema.nullable(),
  at: z.iso.datetime().nullable(),
});
export const WorkoutPushOverviewSchema = z.strictObject({
  /** `false` khi máy chủ chưa có API key. */
  connected: z.boolean(),
  today: LocalDateSchema,
  /** Các bài từ hôm nay của plan đang áp dụng. */
  items: z.array(WorkoutPushItemSchema),
});

/** Phần dùng tới trong phản hồi của intervals.icu. */
export const IntervalsEventsSchema = z.array(
  z.object({ id: z.int().positive(), uid: z.string().nullish() }),
);

export type WorkoutPushError = z.infer<typeof WorkoutPushErrorSchema>;
export type WorkoutPushItem = z.infer<typeof WorkoutPushItemSchema>;
export type WorkoutPushOverview = z.infer<typeof WorkoutPushOverviewSchema>;

export type WorkoutSegment = z.infer<typeof WorkoutSegmentSchema>;
export type WorkoutSegmentNode =
  WorkoutSegment | { readonly repeat: number; readonly steps: readonly WorkoutSegment[] };

/** Một bài gửi đi. `uid` là ID bài trong app nên gửi lại không tạo bài trùng. */
export interface PlannedWorkout {
  readonly uid: string;
  readonly date: string;
  readonly title: string;
  readonly steps: readonly WorkoutSegmentNode[];
}
/** Bài đã gửi cần xoá. `eventId` trống khi app chưa nhận được phản hồi của lần gửi. */
export interface PushedWorkout {
  readonly uid: string;
  readonly date: string;
  readonly eventId: string | null;
}
