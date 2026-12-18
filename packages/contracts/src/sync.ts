import { ActivityRouteSchema } from './activity-detail';
import { z } from 'zod';
import { LocalDateSchema } from './local-date';

const syncTimestamp = z.iso.datetime({ precision: 3 });
const heartRate = z.number().int().positive().nullable();

export const SyncPageSchema = z.object({
  items: z.array(z.unknown()),
  nextCursor: z.string().min(1).nullable(),
});

export const SyncErrorCodeSchema = z.enum([
  'unauthorized',
  'rate_limited',
  'network',
  'invalid_response',
  'fit_too_large',
  'pagination_limit',
  'internal',
  'not_configured',
]);

export const SyncStatusSchema = z.object({
  source: z.literal('intervals_icu'),
  lastSyncedAt: syncTimestamp.nullable(),
  /** Lỗi của lượt đồng bộ gần nhất (T62); null khi lượt gần nhất thành công. */
  lastError: z.object({ code: SyncErrorCodeSchema, failedAt: syncTimestamp }).nullable(),
});

export type SyncStatus = z.infer<typeof SyncStatusSchema>;
export type SyncErrorCode = z.infer<typeof SyncErrorCodeSchema>;

/** Giày, vòng và chỉ số phân tích do các luồng khác quản lý. */
export const SyncedActivitySchema = z.object({
  source: z.literal('garmin'),
  sourceActivityId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u),
  startAt: syncTimestamp,
  localDate: LocalDateSchema,
  sport: z.string().min(1),
  name: z.string().nullable(),
  durationS: z.number().nonnegative(),
  distanceM: z.number().nonnegative(),
  elevationGainM: z.number().nonnegative().nullable(),
  avgHr: heartRate,
  maxHr: heartRate,
  fitObjectKey: z.string().nullable(),
  /** Đường chạy đã cắt và rút gọn (T67). Không có FIT hoặc GPS thì bỏ trống. */
  route: ActivityRouteSchema.nullable().optional(),
});

export const SourceActivitySchema = SyncedActivitySchema.omit({
  source: true,
  fitObjectKey: true,
  route: true,
}).extend({ hasOriginalFit: z.boolean() });

export const SyncedHealthDaySchema = z.object({
  localDate: LocalDateSchema,
  restingHr: heartRate,
  hrvMs: z.number().nonnegative().nullable(),
  sleepDurationS: z.number().nonnegative().nullable(),
  sleepScore: z.number().int().min(0).max(100).nullable(),
  /** VO2 max chạy bộ của Garmin (T64); khoảng hợp lý của người lớn. */
  vo2max: z.number().min(10).max(100).nullish(),
});

export type SourceActivity = z.infer<typeof SourceActivitySchema>;
export type SyncedActivity = z.infer<typeof SyncedActivitySchema>;
export type SyncedHealthDay = z.infer<typeof SyncedHealthDaySchema>;

/** Phần dùng tới trong danh sách activity của intervals.icu (T62). Trường thiếu thì null. */
export const IntervalsActivitiesSchema = z
  .array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      start_date: z.string(),
      start_date_local: z.string(),
      // Cắt chuỗi dài từ nguồn ngoài trước khi ghi D1.
      type: z
        .string()
        .nullish()
        .transform((v) => v?.slice(0, 64)),
      name: z
        .string()
        .nullish()
        .transform((v) => v?.slice(0, 200)),
      moving_time: z.number().nonnegative().nullish(),
      elapsed_time: z.number().nonnegative().nullish(),
      distance: z.number().nonnegative().nullish(),
      total_elevation_gain: z.number().nonnegative().nullish(),
      average_heartrate: z.number().positive().nullish(),
      max_heartrate: z.number().positive().nullish(),
    }),
  )
  .max(2000);

/** Phần dùng tới trong wellness theo ngày của intervals.icu (T62). `id` là ngày YYYY-MM-DD. */
export const IntervalsWellnessSchema = z
  .array(
    z.object({
      id: LocalDateSchema,
      restingHR: z.number().positive().nullish(),
      hrv: z.number().nonnegative().nullish(),
      sleepSecs: z.number().nonnegative().nullish(),
      sleepScore: z.number().min(0).max(100).nullish(),
      vo2max: z.number().positive().nullish(),
    }),
  )
  .max(400);
