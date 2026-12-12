import { z } from 'zod';
import {
  FIT_MAX_MESSAGES,
  FitActivitySchema,
  KmSplitSchema,
  LapDetailSchema,
  WorkoutStepDetailSchema,
} from './activity-detail';
import { LocalDateSchema } from './local-date';
import {
  TestConditionsSchema,
  WorkoutComparisonSchema,
  WorkoutTypeEvidenceSchema,
} from './workout-comparison';

export const ACTIVITY_METRICS_VERSION = 1;
const seconds = z.number().nonnegative();
const pace = z.number().positive();
const dateTime = z.iso.datetime();
const activitySource = z.enum(['garmin', 'fit_upload', 'manual']);
const durationKind = z.enum(['fit_timer', 'activity_duration']);

export const ActivityRpeSchema = z.number().min(0).max(10);
export const AnalysisKmSplitSchema = KmSplitSchema.pick({
  distanceM: true,
  durationS: true,
  avgHr: true,
});
export type AnalysisKmSplit = z.infer<typeof AnalysisKmSplitSchema>;

const effort = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('steady') }),
  z.strictObject({ kind: z.literal('other') }),
  z.strictObject({ kind: z.literal('test_or_race'), measuredTimeS: seconds.positive() }),
]);
const temperature = z.strictObject({
  celsius: z.number().min(-60).max(60),
  source: z.enum(['fit', 'manual', 'weather_observation']),
});
const heartRate = z.strictObject({
  lthr: z.number().int().min(80).max(220).optional(),
  measuredHrMax: z.number().int().min(100).max(230).optional(),
});

export const ActivityAnalysisContextSchema = z.strictObject({
  asOf: dateTime,
  /** FIT đã giải mã từ chính activity đang phân tích. Trần quãng đường giới hạn số km nội suy. */
  fit: FitActivitySchema.refine(({ records }) =>
    records.every(({ distanceM }) => distanceM === null || distanceM <= FIT_MAX_MESSAGES * 1000),
  ).optional(),
  effort: effort.optional(),
  temperature: temperature.optional(),
  targetPaceSPerKm: pace.optional(),
  workoutType: WorkoutTypeEvidenceSchema.optional(),
  testConditions: TestConditionsSchema.optional(),
});
export type ActivityAnalysisContext = z.infer<typeof ActivityAnalysisContextSchema>;

const kmSplits = z.array(AnalysisKmSplitSchema).max(FIT_MAX_MESSAGES);
export const ActivityAnalysisHistoryEntrySchema = z.object({
  activityId: z.string().min(1),
  localDate: LocalDateSchema,
  kmSplits,
});
export type ActivityAnalysisHistoryEntry = z.infer<typeof ActivityAnalysisHistoryEntrySchema>;

export const ActivityAnalysisInputSchema = ActivityAnalysisContextSchema.omit({
  asOf: true,
}).extend({
  activity: z.object({
    id: z.string().min(1),
    startAt: dateTime,
    localDate: LocalDateSchema,
    source: activitySource,
    durationS: seconds,
  }),
  rpe: ActivityRpeSchema.optional(),
  heartRate: heartRate.optional(),
  history: z.array(ActivityAnalysisHistoryEntrySchema),
  storedKmSplits: kmSplits.optional(),
  storedLaps: z.array(LapDetailSchema).optional(),
});
export type ActivityAnalysisInput = z.infer<typeof ActivityAnalysisInputSchema>;

const coverage = z.object({ observedS: seconds, missingS: seconds });
const durationInputs = z.object({ durationS: seconds, durationKind });
const hrReference = z.object({
  basis: z.enum(['lthr', 'hrmax']),
  referenceBpm: z.number().int().positive(),
  source: z.enum(['friel-lthr', 'daniels-hrmax']),
});
const half = coverage.extend({
  durationS: seconds,
  distanceM: z.number().nonnegative(),
  avgHr: z.number().positive().nullable(),
});

function metric<I extends z.ZodType, V extends z.ZodType>(inputs: I, value: V) {
  const trace = z.object({
    version: z.literal(ACTIVITY_METRICS_VERSION),
    formula: z.string(),
    inputs,
    source: z.array(z.string()),
    evidence: z.enum(['measured', 'research', 'physiological_basis', 'app_rule']),
    flags: z.array(z.literal('HR_COVERAGE_PARTIAL')),
  });
  return z.discriminatedUnion('status', [
    trace.extend({ status: z.literal('ok'), value }),
    trace.extend({ status: z.enum(['insufficient_data', 'not_applicable']), reason: z.string() }),
  ]);
}

export const ActivityMetricsV1Schema = z.object({
  kind: z.literal('activity_analysis'),
  version: z.literal(ACTIVITY_METRICS_VERSION),
  workoutComparison: WorkoutComparisonSchema.optional(),
  /** Giữ số gốc để so pace ở lần phân tích sau. */
  kmSplits,
  segments: metric(
    z.object({ splitM: z.number().positive() }),
    z.object({
      km: z.array(KmSplitSchema.pick({ paceSPerKm: true, avgCadenceSpm: true })),
      laps: z.array(LapDetailSchema),
      steps: z.array(WorkoutStepDetailSchema),
    }),
  ),
  sessionRpe: metric(
    durationInputs.extend({ rpe: ActivityRpeSchema.nullable() }),
    z.number().nonnegative(),
  ),
  hrTime: metric(
    durationInputs.extend({ reference: hrReference.nullable(), ...coverage.shape }),
    coverage.extend({
      zonesS: z.record(z.string(), seconds),
      overlapMtS: seconds,
      outsideS: seconds,
    }),
  ),
  drift: metric(
    durationInputs.extend({
      effort: effort.nullable(),
      minimumDurationS: seconds,
      halves: z.tuple([half, half]).nullable(),
    }),
    z.number(),
  ),
  heat: metric(
    z.object({
      effort: effort.nullable(),
      temperature: temperature.nullable(),
      hotAboveC: z.number(),
      tooHotAboveC: z.number(),
    }),
    z.object({
      measuredTimeS: seconds.positive(),
      flags: z.array(z.enum(['HOT', 'TOO_HOT', 'TEMPERATURE_UNKNOWN'])),
    }),
  ),
  comparison: metric(
    z.object({
      targetPaceSPerKm: pace.nullable(),
      toleranceSPerKm: z.number().positive(),
      from: LocalDateSchema.nullable(),
      before: LocalDateSchema,
      minimumRuns: z.number().int().positive(),
      currentHr: z.number().positive().nullable(),
      runs: z.array(
        z.object({
          activityId: z.string().min(1),
          localDate: LocalDateSchema,
          avgHr: z.number().positive(),
        }),
      ),
    }),
    z.object({
      currentHr: z.number().positive(),
      meanHr: z.number().positive(),
      sampleSdHr: z.number().nonnegative(),
      deltaHr: z.number(),
      conclusion: z.enum(['inconclusive', 'below_baseline', 'above_baseline', 'at_baseline']),
    }),
  ),
});
export type ActivityMetricsV1 = z.infer<typeof ActivityMetricsV1Schema>;
