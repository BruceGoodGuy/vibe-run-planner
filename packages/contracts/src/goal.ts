import { z } from 'zod';
import { BenchmarkCandidateSchema, BenchmarkFlagSchema } from './benchmark';
import { LocalDateSchema } from './local-date';

/**
 * Giới hạn kiểm dữ liệu cho đầu vào đặt mục tiêu: chặn số vô lý, KHÔNG phải ngưỡng khoa học.
 * Schema và domain (`computeGoal`) cùng dùng, nên giá trị qua được Zod thì domain không throw.
 */
export const GOAL_INPUT_LIMITS = {
  forecastTemperatureC: { min: -60, max: 60 },
  avgWeeklyKm: { min: 0, max: 1000 },
  longestRunKm: { min: 0, max: 500 },
} as const;

/** Miền nhiệt độ dự báo đã đối chiếu với VDOT O2, spec §3.5. */
export const RACE_HEAT_FORECAST_RANGE_C = { min: 15, max: 35 } as const;

const bounded = (l: { readonly min: number; readonly max: number }) =>
  z.number().min(l.min).max(l.max);

export const GoalModeSchema = z.enum(['crazy', 'standard']);
export type GoalMode = z.infer<typeof GoalModeSchema>;

/** Đầu vào đặt mục tiêu ba mức (spec §3, T13). */
export const GoalInputSchema = z.strictObject({
  benchmark: BenchmarkCandidateSchema,
  race: z.strictObject({
    distanceM: z.number().positive().max(1_000_000),
    date: LocalDateSchema,
    forecastTemperatureC: bounded(GOAL_INPUT_LIMITS.forecastTemperatureC).optional(),
  }),
  mode: GoalModeSchema,
  training4w: z
    .strictObject({
      avgWeeklyKm: bounded(GOAL_INPUT_LIMITS.avgWeeklyKm).optional(),
      longestRunKm: bounded(GOAL_INPUT_LIMITS.longestRunKm).optional(),
    })
    .optional(),
});

export type GoalInputDto = z.infer<typeof GoalInputSchema>;

/** Mức bằng chứng (spec §7): nghiên cứu, còn tranh luận, quy tắc app. */
export const EvidenceLevelSchema = z.enum(['research', 'debated', 'app_rule']);
export type EvidenceLevel = z.infer<typeof EvidenceLevelSchema>;

export const GoalSourceIdSchema = z.enum([
  'riegel-1981',
  'vickers-vertosick-2016',
  'vdot-o2',
  'app-rule',
]);
export type GoalSourceId = z.infer<typeof GoalSourceIdSchema>;

const GoalProgressSuppressionReasonSchema = z.enum([
  'PROGRESS_SUPPRESSED_TAPER_ONLY',
  'PROGRESS_SUPPRESSED_BENCHMARK_NOT_FRESH',
  /** Spec §3.4 chỉ định nghĩa tuần chất lượng cho lịch do engine xếp. */
  'PROGRESS_SUPPRESSED_IMPORTED_PLAN',
  /** Lịch Crazy có bài nặng bị sửa nhẹ đi so với bài engine xếp (T26). */
  'PROGRESS_SUPPRESSED_EDITED_PLAN',
]);
export type GoalProgressSuppressionReason = z.infer<typeof GoalProgressSuppressionReasonSchema>;

const step = <C extends string, I extends z.ZodRawShape>(code: C, inputs: I) =>
  z.strictObject({
    code: z.literal(code),
    deltaS: z.int(),
    inputs: z.strictObject(inputs),
    source: GoalSourceIdSchema,
    evidence: EvidenceLevelSchema,
  });

/**
 * Một dòng tính hiện cho người dùng. `inputs` có kiểu riêng theo `code` để nhận xét AI trỏ
 * `evidence` vào đúng tên chỉ số và code so lại được từng số (spec §11.4).
 */
export const GoalStepSchema = z.discriminatedUnion('code', [
  step('CONVERSION_RIEGEL', {
    fromDistanceM: z.number(),
    toDistanceM: z.number(),
    benchmarkTimeS: z.number(),
    exponent: z.number(),
  }),
  step('CONVERSION_MARATHON_MODEL', {
    fromDistanceM: z.number(),
    benchmarkTimeS: z.number(),
    avgWeeklyKm: z.number(),
    exponent: z.number(),
  }),
  step('ENDURANCE_NOT_APPLIED', {
    avgWeeklyKm: z.number().nullable(),
    longestRunKm: z.number().nullable(),
  }),
  step('HEAT_NOT_APPLIED', { forecastTemperatureC: z.number().nullable() }),
  z.strictObject({
    code: z.literal('HEAT_FORECAST'),
    deltaS: z.int().nonnegative(),
    inputs: z.strictObject({
      forecastTemperatureC: bounded({
        min: RACE_HEAT_FORECAST_RANGE_C.min,
        max: GOAL_INPUT_LIMITS.forecastTemperatureC.max,
      }),
      baseTimeS: z.int().positive(),
    }),
    source: z.literal('vdot-o2'),
    evidence: z.literal('app_rule'),
  }),
  step('PROGRESS', {
    capFraction: z.number(),
    daysToRace: z.int(),
    mode: GoalModeSchema,
    qualityWeeks: z.int().nonnegative().optional(),
    suppressionReason: GoalProgressSuppressionReasonSchema.optional(),
  }),
]);

export type GoalStep = z.infer<typeof GoalStepSchema>;
export type GoalStepCode = GoalStep['code'];

export const GoalConditionSchema = z.discriminatedUnion('code', [
  z.strictObject({ code: z.literal('COMPLETE_KEY_SESSIONS') }),
  z.strictObject({ code: z.literal('COMPLETE_LONG_RUN') }),
  // Đọc điều kiện nhiệt của các plan đã lưu từ engine v3.
  z.strictObject({ code: z.literal('RACE_TEMPERATURE_AT_MOST'), maxC: z.number() }),
  z.strictObject({ code: z.literal('HEALTHY_TAPER') }),
]);

export type GoalCondition = z.infer<typeof GoalConditionSchema>;

export const GoalTierSchema = z.enum(['safe', 'target', 'ambitious']);
export type GoalTier = z.infer<typeof GoalTierSchema>;

export const GoalLevelSchema = z.strictObject({
  tier: GoalTierSchema,
  timeS: z.int().positive(),
  /** Giây mỗi km, làm tròn lên. */
  paceSPerKm: z.int().positive(),
  conditions: z.array(GoalConditionSchema),
});

export type GoalLevel = z.infer<typeof GoalLevelSchema>;

export const GoalNoteCodeSchema = z.enum([
  'RACE_FORECAST_HOT',
  'RACE_FORECAST_UNKNOWN',
  'RACE_HEAT_OUTSIDE_MODEL',
  'PROGRESS_RULE_PENDING',
  /** Chạy dài nhất 4 tuần dưới 75% cự ly HM hoặc dưới 24 km cho marathon (spec §3.2). */
  'LONG_RUN_SHORT',
  /** Thiếu km tuần hoặc chạy dài nhất: không đánh giá được sức bền. */
  'TRAINING_HISTORY_UNKNOWN',
]);

export type GoalNoteCode = z.infer<typeof GoalNoteCodeSchema>;

/** Kết quả đặt mục tiêu (domain trả, T15 gửi cho client). Nguồn kiểu duy nhất cho cả hai phía. */
export const GoalBreakdownSchema = z.strictObject({
  engineVersion: z.int().positive(),
  raceDistanceM: z.number().positive(),
  daysToRace: z.int().positive(),
  /** Tổng `deltaS` của mọi dòng bằng `targetTimeS`. */
  steps: z.array(GoalStepSchema),
  targetTimeS: z.int().positive(),
  /** Theo thứ tự An toàn, Mục tiêu, Tham vọng (thời gian giảm dần). */
  levels: z.tuple([GoalLevelSchema, GoalLevelSchema, GoalLevelSchema]),
  /** Cờ `warn` của mốc (spec §2.2), để UI giải thích. */
  benchmarkFlags: z.array(BenchmarkFlagSchema),
  notes: z.array(GoalNoteCodeSchema),
});

export type GoalBreakdown = z.infer<typeof GoalBreakdownSchema>;
