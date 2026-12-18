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
  /** VO2 max chạy bộ do Garmin ước tính (T64); app chỉ hiển thị. */
  vo2max: z.strictObject({
    latest: z.strictObject({ date: LocalDateSchema, value: z.number().positive() }).nullable(),
    weeks: z.array(
      z.strictObject({ weekStart: LocalDateSchema, value: z.number().positive().nullable() }),
    ),
  }),
  /** Dải HRV bình thường μ ± 0,5σ (ln) của 60 ngày trước (spec §5, T64); `null` khi thiếu đêm. */
  hrvBand: z
    .strictObject({
      lowMs: z.number().positive(),
      highMs: z.number().positive(),
      baselineNights: count,
    })
    .nullable(),
  /** Độ khó từng ngày: tổng tải session-RPE (RPE × phút) các buổi đã chạy (T64, spec §6). */
  loadHeatmap: z.strictObject({
    weeks: z.array(
      z.strictObject({
        weekStart: LocalDateSchema,
        total: z.number().nonnegative(),
        days: z.array(
          z.strictObject({
            date: LocalDateSchema,
            load: z.number().nonnegative().nullable(),
            runs: count,
            missingRpe: count,
          }),
        ),
      }),
    ),
    maxDayLoad: z.number().nonnegative(),
    hardestWeekStart: LocalDateSchema.nullable(),
  }),
});
export type Insights = z.infer<typeof InsightsSchema>;

const signal = z.strictObject({
  last: z.number().positive().nullable(),
  avg7: windowMean,
  /** 14 ngày, cũ trước, ngày cuối là hôm nay (T66). */
  series: z.array(z.number().positive().nullable()).length(14),
});

const readinessSchema = z.strictObject({
  level: z.enum(['low', 'moderate', 'high']).nullable(),
  hrv: z
    .strictObject({
      status: z.enum(['low', 'normal', 'high']),
      mean7Ms: z.number().positive(),
      lowMs: z.number().positive(),
      highMs: z.number().positive(),
      nights7: count,
      baselineNights: count,
    })
    .nullable(),
  restingHr: z
    .strictObject({
      mean7: z.number().positive(),
      baseline: z.number().positive(),
      flagged: z.boolean(),
    })
    .nullable(),
  sleep: z.strictObject({ mean7S: z.number().nonnegative(), flagged: z.boolean() }).nullable(),
  /** HRV thấp và có bài nặng (không phải buổi test) hôm nay hoặc ngày mai: cho tạo đề xuất. */
  canPropose: z.boolean(),
});

/**
 * `GET /api/insights/today` (T25): màn Hôm nay. Mức sẵn sàng (T65) là mức Thấp/Vừa/Cao theo quy
 * tắc spec §5, không phải điểm 0-100 tổng hợp (spec §11.3).
 */
export const TodayOverviewSchema = z.strictObject({
  today: LocalDateSchema,
  plan: z
    .strictObject({
      id: z.string().min(1),
      name: z.string().min(1),
      week: z.strictObject({ number: z.int().positive(), total: z.int().positive() }).nullable(),
    })
    .nullable(),
  workout: z
    .strictObject({
      purpose: WorkoutPurposeSchema,
      title: z.string().min(1).nullable(),
      distanceM: z.number().positive(),
      durationS: z.int().positive(),
      /** false: plan chưa có pace, km và phút đều là giới hạn dừng (spec §212). */
      paced: z.boolean(),
      hard: z.boolean(),
    })
    .nullable(),
  week: z.strictObject({
    days: z
      .array(
        z.strictObject({
          date: LocalDateSchema,
          plannedKm: z.number().nonnegative(),
          actualKm: z.number().nonnegative(),
        }),
      )
      .length(7),
    plannedKm: z.number().nonnegative(),
    actualKm: z.number().nonnegative(),
    plannedSessions: count,
    doneSessions: count,
  }),
  signals: z.strictObject({ sleepDurationS: signal, hrvMs: signal, restingHr: signal }),
  readiness: readinessSchema,
});
export type TodayOverviewDto = z.infer<typeof TodayOverviewSchema>;
