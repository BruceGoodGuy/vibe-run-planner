import { z } from 'zod';
import { ActivityMetricsV1Schema, ActivityRpeSchema } from './activity-analysis';
import { ActivityRouteSchema } from './activity-detail';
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
  /** Đường chạy đã cắt 200 m đầu/cuối (T67). Không có GPS, buổi cũ hoặc đã xoá thì `null`. */
  route: ActivityRouteSchema.nullable().optional(),
});
export type ActivityReview = z.infer<typeof ActivityReviewSchema>;

/** Số buổi mỗi trang của Lịch sử chạy (T67). */
export const ACTIVITY_HISTORY_PAGE = 20;

/** `GET /api/activities` (T67): lịch sử chạy, mới nhất trước. */
export const ActivityHistorySchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        name: z.string().nullable(),
        localDate: LocalDateSchema,
        startAt: z.iso.datetime(),
        distanceM: z.number().nonnegative(),
        durationS: z.number().nonnegative(),
        avgHr: z.number().nullable(),
        /** Nhịp tim cao nhất của buổi: để chọn buổi hết sức làm HRmax (T70). */
        maxHr: z.number().nullable(),
        /** RPE check-in mới nhất (0–10), `null` khi chưa chấm (T70). */
        rpe: z.number().int().min(0).max(10).nullable(),
        route: ActivityRouteSchema.nullable(),
      }),
    )
    .max(ACTIVITY_HISTORY_PAGE),
  /** Truyền vào `before` để lấy trang kế; `null` khi hết. */
  nextBefore: z.iso.datetime().nullable(),
});
export type ActivityHistory = z.infer<typeof ActivityHistorySchema>;

/** Tham số `before` của `GET /api/activities`: giờ bắt đầu của buổi cuối trang trước. */
export const ActivityHistoryBeforeSchema = z.iso.datetime().optional();
