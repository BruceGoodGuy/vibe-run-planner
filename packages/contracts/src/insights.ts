import { z } from 'zod';
import { LocalDateSchema } from './local-date';
import { WorkoutPurposeSchema } from './plan';

/** Môn được tính là chạy bộ (khớp `sport` của Garmin/intervals.icu, chữ thường). */
export const RUN_SPORTS = [
  'running',
  'run',
  'trail_run',
  'trailrun',
  'trail_running',
  'treadmill_running',
  'virtualrun',
] as const;

const count = z.int().nonnegative();
const windowMean = z.strictObject({ mean: z.number().positive(), days: count }).nullable();
const trend = z.strictObject({ last7: windowMean, last28: windowMean });

const prediction = z.discriminatedUnion('status', [
  z.strictObject({
    distanceM: z.number().positive(),
    status: z.literal('predicted'),
    timeS: z.int().positive(),
    method: z.enum(['benchmark', 'riegel', 'marathon_model_1']),
  }),
  z.strictObject({
    distanceM: z.number().positive(),
    status: z.literal('unavailable'),
    reason: z.enum(['MARATHON_BENCHMARK_DISTANCE', 'MISSING_WEEKLY_KM']),
  }),
]);

/** `GET /api/insights` (T27): số do code tính, không có số do AI sinh. */
export const InsightsSchema = z.strictObject({
  today: LocalDateSchema,
  health: z.strictObject({ restingHr: trend, hrvMs: trend, sleepDurationS: trend }),
  load: z.strictObject({
    last7Km: z.number().nonnegative(),
    weeklyAvg28Km: z.number().nonnegative(),
    ratio: z.number().nonnegative().nullable(),
  }),
  predictions: z
    .strictObject({
      benchmark: z.strictObject({
        date: LocalDateSchema,
        distanceM: z.number().positive(),
        timeS: z.number().positive(),
        /** Mốc chạy lúc nóng (cờ HOT, spec §3.3): pace có thể chậm hơn sức thật. */
        hot: z.boolean(),
      }),
      avgWeeklyKm: z.number().nonnegative().nullable(),
      items: z.array(prediction),
    })
    .nullable(),
  /** PAR-Q+ có câu "Có": không hiện dự đoán thành tích (spec §1.1). */
  predictionsHidden: z.enum(['par_q']).nullable(),
  review: z
    .strictObject({
      plan: z.strictObject({ id: z.string().min(1), name: z.string().min(1) }),
      from: LocalDateSchema,
      through: LocalDateSchema,
      plannedWorkouts: count,
      matchedWorkouts: count,
      plannedKm: z.number().nonnegative(),
      actualKm: z.number().nonnegative(),
      byPurpose: z.array(
        z.strictObject({
          purpose: WorkoutPurposeSchema,
          planned: count,
          matched: count,
          allPass: count,
          flagged: count,
          failed: count,
          insufficient: count,
        }),
      ),
    })
    .nullable(),
});
export type Insights = z.infer<typeof InsightsSchema>;
