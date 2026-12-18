import { z } from 'zod';
import { BenchmarkCandidateSchema, BenchmarkFlagSchema } from './benchmark';
import { GOAL_INPUT_LIMITS, GoalBreakdownSchema, GoalInputSchema } from './goal';
import { LocalDateSchema } from './local-date';
import { PlanImportTextSchema, PlanImportV1Schema } from './plan-import';

const { avgWeeklyKm, longestRunKm: longestRun } = GOAL_INPUT_LIMITS;
const race = GoalInputSchema.shape.race;
const weekday = z.int().min(1).max(7);
const gymWeekdays = z
  .array(weekday)
  .max(7)
  .refine((days) => new Set(days).size === days.length)
  .transform((days) => days.sort((a, b) => a - b));

const availability = z
  .array(
    z.strictObject({
      /** Thứ Hai = 1, Chủ nhật = 7. */
      weekday,
      maxMinutes: z
        .int()
        .positive()
        .max(24 * 60),
    }),
  )
  .max(7)
  .refine((days) => new Set(days.map((d) => d.weekday)).size === days.length)
  .transform((days) => days.sort((a, b) => a.weekday - b.weekday));

/** Đầu vào cho phần chuẩn bị T14. Profile và cổng đủ dữ liệu V01 thuộc T11/T16. */
export const PlanPreparationInputSchema = z.strictObject({
  race,
  benchmark: BenchmarkCandidateSchema.nullable(),
  /** 12 tuần lịch đã hoàn tất, từ cũ tới mới. */
  weeklyKm: z.array(z.number().min(avgWeeklyKm.min).max(avgWeeklyKm.max)).length(12),
  longestRunKm: z.number().min(longestRun.min).max(longestRun.max),
  availability,
  longRunWeekday: weekday,
  legGymWeekdays: gymWeekdays,
  upperGymWeekdays: gymWeekdays,
  heartRate: z.strictObject({
    measuredHrMax: z.int().min(100).max(230).optional(),
    lthr: z.int().min(80).max(220).optional(),
  }),
  parQPositive: z.boolean(),
  /**
   * Chế độ lập plan (T59, spec §1.3). Chỉ ghi khi là `basic`; thiếu nghĩa là Nâng cao, nên snapshot
   * và mã băm của plan cũ không đổi. `basic` miễn nhịp tim, tim nghỉ và gym ở V01.
   */
  planMode: z.literal('basic').optional(),
  /** Nguồn mốc tính pace khi không phải mốc có bằng chứng (chỉ ghi ở chế độ Cơ bản). */
  paceBasis: z.literal('self_reported_result').optional(),
});

export const PlanPreparationSnapshotSchema = PlanPreparationInputSchema.extend({
  today: LocalDateSchema,
});
export const ImportedPlanSnapshotSchema = z.strictObject({
  format: z.literal('runplanner.plan-import-snapshot/v1'),
  inputs: PlanPreparationSnapshotSchema,
  document: PlanImportV1Schema,
});

export type PlanPreparationInput = z.input<typeof PlanPreparationInputSchema>;
export type PlanPreparationSnapshot = z.infer<typeof PlanPreparationSnapshotSchema>;

const benchmarkChoice = z.enum(['reuse', 'retest']);
export const CrazyPlanInputSchema = PlanPreparationInputSchema.extend({ benchmarkChoice });
export const CrazyPlanSnapshotSchema = CrazyPlanInputSchema.extend({
  today: LocalDateSchema,
  /** Nguồn lập plan gắn ngày của buổi test đã được xác nhận kết quả. */
  completedTestDate: LocalDateSchema.optional(),
}).refine(
  ({ today, benchmark, completedTestDate }) =>
    completedTestDate === undefined ||
    (completedTestDate === benchmark?.date && completedTestDate <= today),
  { path: ['completedTestDate'] },
);
export type CrazyPlanInput = z.input<typeof CrazyPlanInputSchema>;
export type CrazyPlanSnapshot = z.infer<typeof CrazyPlanSnapshotSchema>;

const phase = z.enum(['base', 'build', 'peak', 'taper']);
const dates = { startDate: LocalDateSchema, endDate: LocalDateSchema };
const period = z.strictObject({ ...dates, phase, volumeFraction: z.number().positive().max(1) });
const zone = z.enum(['E', 'M', 'T', 'I', 'R', 'HM', 'test']);
export const WorkoutPurposeSchema = z.enum([
  'aerobic_endurance',
  'long_endurance',
  'recovery',
  'running_economy',
  'lactate_threshold',
  'vo2max',
  'race_specific',
  'benchmark_test',
]);
const purpose = WorkoutPurposeSchema;
const positiveInteger = z.int().positive();
const nonnegative = z.number().nonnegative();
const nullableNonnegative = nonnegative.nullable();
const pace = z.strictObject({ fastS: positiveInteger, slowS: positiveInteger });
const hrZone = z.strictObject({
  name: z.string(),
  pctMin: nullableNonnegative,
  pctMax: nullableNonnegative,
  minBpm: nullableNonnegative,
  maxBpm: nullableNonnegative,
  condition: z.literal('WELL_TRAINED_ONLY').nullable(),
});
const target = z.discriminatedUnion('method', [
  z.strictObject({ method: z.literal('pace'), pace }),
  z.strictObject({ method: z.literal('heart_rate'), zone: hrZone }),
  z.strictObject({ method: z.literal('rpe'), min: positiveInteger, max: positiveInteger }),
]);
export const WorkoutSegmentSchema = z.strictObject({
  zone,
  distanceM: nullableNonnegative,
  durationS: positiveInteger,
  target,
});
export const WorkoutTraceSchema = z.strictObject({
  purpose,
  secondary_purpose: z.literal('race_specific').optional(),
  unpaced_easy_limit: z
    .strictObject({
      maxDurationS: positiveInteger,
      evidence: z.literal('app_rule'),
    })
    .optional(),
  pace_source: z
    .strictObject({
      benchmark: BenchmarkCandidateSchema.pick({ date: true, distanceM: true, timeS: true }),
      vdot: z.number().positive(),
      vdotSource: z.literal('daniels-gilbert-1979'),
      /** Có khi mốc do người dùng tự khai ở chế độ Cơ bản (T59): pace là ước lượng. */
      basis: z.literal('self_reported_result').optional(),
      ranges: z.array(
        z.strictObject({
          zone,
          pace,
          source: z.enum(['vdot-o2-2026-12-07', 'daniels-gilbert-1979']),
          evidence: z.literal('app_rule').optional(),
        }),
      ),
    })
    .nullable(),
  hr_source: z
    .strictObject({
      basis: z.enum(['lthr', 'hrmax']),
      source: z.enum(['friel-lthr', 'daniels-hrmax']),
      referenceBpm: positiveInteger,
      ranges: z.array(
        z.strictObject({ zone, hr: hrZone, evidence: z.literal('app_rule').optional() }),
      ),
    })
    .nullable(),
  volume_rule: z.strictObject({
    weekDistanceM: nonnegative,
    quality: z.array(
      z.strictObject({
        zone: zone.exclude(['E']),
        distanceM: nonnegative,
        weekPercent: nonnegative,
        maxPercent: nullableNonnegative,
        source: z.enum(['daniels-running-formula', 'app-rule']),
        evidence: z.literal('app_rule'),
      }),
    ),
  }),
  placement: z.strictObject({
    previousHardHours: nullableNonnegative,
    nextHardHours: nullableNonnegative,
    previousLegGymHours: nullableNonnegative,
    nextLegGymHours: nullableNonnegative,
  }),
  rules: z.array(z.string()).min(1),
  adjustments: z.array(
    z.enum(['LEG_GYM', 'HEAVY_SPACING', 'LIMITED_VOLUME_OR_TIME', 'LONG_RUN_VOLUME_LIMIT']),
  ),
});
export type WorkoutTrace = z.infer<typeof WorkoutTraceSchema>;

const workout = z.strictObject({
  date: LocalDateSchema,
  phase,
  purpose,
  distanceM: z.number().positive(),
  hard: z.boolean(),
  durationS: positiveInteger,
  segments: z.array(WorkoutSegmentSchema).min(1),
  trace: WorkoutTraceSchema,
  /** Tên do người dùng đặt: plan import hoặc bài đã sửa. */
  title: PlanImportTextSchema.optional(),
});
const benchmarkPreview = {
  flags: z.array(BenchmarkFlagSchema),
  recommendedChoice: benchmarkChoice.nullable(),
};

/** Dữ liệu preview dùng chung giữa engine và màn Crazy. Mốc chỉ hiện qua các trường trong trace. */
export const CrazyPlanPreviewSchema = z.strictObject({
  engineVersion: positiveInteger,
  branch: z.enum(['taper_only', 'crazy']),
  daysToRace: positiveInteger,
  status: z.enum(['crazy', 'benchmark_pending', 'easy_only']),
  advisory: z.enum(['CONSULT_DOCTOR', 'REGENERATE_AFTER_TEST']).nullable(),
  avgWeeklyKm: nonnegative,
  benchmark: z.discriminatedUnion('status', [
    z.strictObject({ ...benchmarkPreview, status: z.literal('reuse') }),
    z.strictObject({ ...benchmarkPreview, status: z.literal('none') }),
    z.strictObject({
      ...benchmarkPreview,
      status: z.literal('test_scheduled'),
      test: z.strictObject({
        date: LocalDateSchema,
        distanceM: z.union([z.literal(3000), z.literal(5000)]),
      }),
    }),
  ]),
  qualityWeeks: z.int().nonnegative(),
  goal: GoalBreakdownSchema.nullable(),
  goalUnavailableReason: z
    .enum(['CRAZY_MARATHON_FINISH_ONLY', 'MARATHON_BENCHMARK_DISTANCE'])
    .nullable(),
  suggestedRaceDistanceM: z.number().positive().nullable(),
  blocks: z.array(
    z.strictObject({ ...dates, kind: z.enum(['easy', 'test_recovery', 'build', 'taper', 'race']) }),
  ),
  weeks: z.array(
    z.strictObject({
      ...dates,
      partial: z.boolean(),
      periods: z.array(period),
      recovery: z.boolean(),
      fullWeekTargetM: nonnegative,
      fullWeekDistanceM: nonnegative,
      distanceM: nonnegative,
      qualityWeek: z.boolean(),
      gym: z.array(z.strictObject({ date: LocalDateSchema, kind: z.enum(['legs', 'upper']) })),
      workouts: z.array(workout),
      trace: z.strictObject({ rules: z.tuple([z.literal('V04')]) }),
    }),
  ),
  taper: z.strictObject({
    startDate: LocalDateSchema,
    referenceWeekM: nonnegative,
    stages: z.array(period),
  }),
  race: z.strictObject({
    date: LocalDateSchema,
    distanceM: z.number().positive(),
    notes: z.array(z.literal('STOP_HEAVY_LEG_GYM')),
  }),
});
export type CrazyPlanPreview = z.infer<typeof CrazyPlanPreviewSchema>;

export const StandardPlanPreviewSchema = CrazyPlanPreviewSchema.omit({
  branch: true,
  daysToRace: true,
  benchmark: true,
  blocks: true,
  suggestedRaceDistanceM: true,
}).extend({
  status: z.enum(['standard', 'benchmark_pending', 'easy_only']),
  benchmarkFlags: z.array(BenchmarkFlagSchema),
  goalUnavailableReason: z.literal('MARATHON_BENCHMARK_DISTANCE').nullable(),
});
