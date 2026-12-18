import { z } from 'zod';
import { ActivityMetricsV1Schema, ActivityRpeSchema } from './activity-analysis';
import { LocalDateSchema } from './local-date';

/** Màn Đánh giá sau buổi chạy (T24). Mọi số do code tính; AI nằm ở `/review` riêng. */
export const ActivityReviewSchema = z.strictObject({
  activity: z.strictObject({
    id: z.string().min(1),
    name: z.string().nullable(),
    localDate: LocalDateSchema,
    startAt: z.iso.datetime(),
    sport: z.string(),
    source: z.enum(['garmin', 'fit_upload', 'manual']),
    distanceM: z.number().nonnegative(),
    durationS: z.number().nonnegative(),
    elevationGainM: z.number().nullable(),
    avgHr: z.number().nullable(),
    maxHr: z.number().nullable(),
  }),
  rpe: ActivityRpeSchema.nullable(),
  /** `null`: chưa phân tích hoặc snapshot bản cũ. */
  metrics: ActivityMetricsV1Schema.nullable(),
  /** Sức khoẻ của ngày chạy (giấc ngủ đêm trước, HRV), nếu đồng hồ có gửi. */
  health: z
    .strictObject({
      sleepDurationS: z.number().nonnegative().nullable(),
      hrvMs: z.number().nonnegative().nullable(),
      restingHr: z.number().nonnegative().nullable(),
    })
    .nullable(),
});
export type ActivityReview = z.infer<typeof ActivityReviewSchema>;
