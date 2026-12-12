import { z } from 'zod';
import { LocalDateSchema } from './local-date';
import { WorkoutPurposeSchema, WorkoutSegmentSchema, WorkoutTraceSchema } from './plan';

const range = z.strictObject({ min: z.number().nullable(), max: z.number().nullable() });
const segmentIndex = z.int().nonnegative();
const code = z.enum([
  'target_pace',
  'target_hr',
  'target_rpe',
  'test_opening',
  'test_pacing',
  'test_effort',
  'test_conditions',
]);
const evidence = z.enum(['measured', 'physiological_basis', 'app_rule']);

export const WorkoutTypeEvidenceSchema = z
  .strictObject({
    type: WorkoutPurposeSchema,
    source: z.enum(['device_workout', 'manual']),
    testDistanceM: z.union([z.literal(3000), z.literal(5000)]).optional(),
  })
  .refine(({ type, testDistanceM }) => type === 'benchmark_test' || testDistanceM === undefined);
export type WorkoutTypeEvidence = z.infer<typeof WorkoutTypeEvidenceSchema>;

export const TestConditionsSchema = z.strictObject({
  legGymHoursBefore: z.number().nonnegative().optional(),
  sleepHoursNightBefore: z.number().min(0).max(24).optional(),
});
export type TestConditions = z.infer<typeof TestConditionsSchema>;

const targetCriterion = z.strictObject({
  kind: z.literal('target'),
  segmentIndex,
  target: WorkoutSegmentSchema.shape.target,
  source: z.string().min(1),
  evidence,
  hotHr: z.strictObject({ range, source: z.string().min(1) }).nullable(),
});
const criterion = z.discriminatedUnion('kind', [
  targetCriterion,
  z.strictObject({
    kind: z.literal('test_opening'),
    segmentIndex,
    minPaceSPerKm: z.number().positive(),
  }),
  z.strictObject({ kind: z.enum(['test_pacing', 'test_effort', 'test_conditions']), segmentIndex }),
]);
export const WorkoutCriteriaSchema = z.strictObject({
  version: z.literal(1),
  items: z.array(criterion).min(1),
});
export type WorkoutCriteria = z.infer<typeof WorkoutCriteriaSchema>;
export type WorkoutCriterion = z.infer<typeof criterion>;

export const WorkoutAssessmentSnapshotSchema = z.strictObject({
  id: z.string().min(1),
  planId: z.string().min(1),
  planRevision: z.string().regex(/^[a-f0-9]{64}$/),
  engineVersion: z.int().positive(),
  localDate: LocalDateSchema,
  type: WorkoutPurposeSchema,
  title: z.string(),
  durationS: z.number().positive().nullable(),
  segments: z.array(WorkoutSegmentSchema).min(1),
  criteria: WorkoutCriteriaSchema,
});
export type WorkoutAssessmentSnapshot = z.infer<typeof WorkoutAssessmentSnapshotSchema>;

export const WorkoutComparisonCandidateSchema = WorkoutAssessmentSnapshotSchema.extend({
  criteria: WorkoutCriteriaSchema.nullable(),
  trace: WorkoutTraceSchema,
  token: z.string().min(1),
  claimed: z.boolean(),
}).refine(
  ({ type, trace, segments, criteria }) =>
    type === trace.purpose &&
    (type === 'benchmark_test'
      ? segments.filter(({ zone }) => zone === 'test').length === 1
      : segments.every(({ zone }) => zone !== 'test')) &&
    (criteria === null ||
      criteria.items.every(({ kind, segmentIndex }) => {
        const segment = segments[segmentIndex];
        return segment && (kind === 'target' ? segment.zone !== 'test' : segment.zone === 'test');
      })),
);
export type WorkoutComparisonCandidate = z.infer<typeof WorkoutComparisonCandidateSchema>;

export interface WorkoutComparisonWrite {
  readonly expected: {
    readonly matchedWorkoutId: string | null;
    readonly localDate: z.infer<typeof LocalDateSchema>;
    readonly startAt: string;
  };
  readonly matchedWorkoutId: string | null;
  readonly token?: string;
}

const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('workout') }),
  z.strictObject({
    kind: z.enum(['segment', 'test_segment']),
    segmentIndex,
    fromS: z.number().nonnegative().nullable(),
    toS: z.number().nonnegative().nullable(),
  }),
]);
const conditions = z.strictObject({
  temperatureC: z.number().nullable(),
  legGymHoursBefore: z.number().nullable(),
  sleepHoursNightBefore: z.number().nullable(),
});
const result = z.strictObject({
  code,
  scope,
  status: z.enum(['pass', 'flag', 'fail', 'insufficient_data']),
  actual: z.union([z.number(), z.boolean(), z.array(z.number()), conditions]).nullable(),
  unit: z.enum(['s/km', 'bpm', 'RPE', 'confirmation', '°C/h']),
  threshold: z.union([
    range,
    z.strictObject({ relation: z.literal('non_increasing') }),
    z.strictObject({ confirmed: z.literal(true) }),
    z.strictObject({
      hotAboveC: z.number(),
      tooHotAboveC: z.number(),
      minLegGymHours: z.number(),
      minSleepHours: z.number(),
    }),
  ]),
  source: z.array(z.string()).min(1),
  evidence,
  reason: z.string().min(1),
  coverage: z
    .strictObject({ observedS: z.number().nonnegative(), missingS: z.number().nonnegative() })
    .optional(),
});
export type WorkoutCriterionResult = z.infer<typeof result>;

export const UnmatchedWorkoutReasonSchema = z.enum([
  'missing_workout_type',
  'no_candidate',
  'missing_duration',
  'duration_tie',
  'corrupt_candidate',
  'workout_claimed',
  'historical_workout_missing',
  'historical_basis_missing',
]);
export type UnmatchedWorkoutReason = z.infer<typeof UnmatchedWorkoutReasonSchema>;

const matchedComparison = z.strictObject({
  version: z.literal(1),
  status: z.literal('matched'),
  basis: z.enum(['current', 'workout_changed', 'retained_measurements']),
  typeEvidence: WorkoutTypeEvidenceSchema.nullable(),
  workout: WorkoutAssessmentSnapshotSchema.extend({
    maxDurationS: z.number().positive().nullable().optional(),
  }).transform(({ maxDurationS, ...workout }) => {
    void maxDurationS;
    return workout;
  }),
  conditions: TestConditionsSchema.optional(),
  results: z.array(result).min(1),
});
export const WorkoutComparisonSchema = z.discriminatedUnion('status', [
  z.strictObject({
    version: z.literal(1),
    status: z.literal('unmatched'),
    reason: z.preprocess(
      (reason) => (reason === 'duration_limit' ? 'no_candidate' : reason),
      UnmatchedWorkoutReasonSchema,
    ),
    typeEvidence: WorkoutTypeEvidenceSchema.nullable(),
    historical: matchedComparison.optional(),
  }),
  matchedComparison,
]);
export type WorkoutComparison = z.infer<typeof WorkoutComparisonSchema>;
