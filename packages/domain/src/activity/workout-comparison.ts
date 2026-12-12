import type {
  ActivityMetricsV1,
  FitActivity,
  PlanWorkout,
  TestConditions,
  UnmatchedWorkoutReason,
  WorkoutAssessmentSnapshot,
  WorkoutCriteria,
  WorkoutCriterion,
  WorkoutCriterionResult,
  WorkoutTypeEvidence,
} from '@run-planner/contracts';
import { BENCHMARK_RULES } from '../benchmark/validity';
import { workoutMeasurements } from './workout-measurements';

type Target = Extract<WorkoutCriterion, { kind: 'target' }>;
type Result = WorkoutCriterionResult;
type TestConfiguration = { openingMinPaceSPerKm?: number; nonSlowingKm?: boolean };

export function deriveWorkoutCriteria(
  segments: PlanWorkout['segments'],
  trace: PlanWorkout['trace'],
  test?: TestConfiguration,
): WorkoutCriteria {
  const items: WorkoutCriterion[] = [];
  for (const [segmentIndex, { zone, target }] of segments.entries()) {
    if (zone === 'test') {
      if (test?.openingMinPaceSPerKm !== undefined)
        items.push({
          kind: 'test_opening',
          segmentIndex,
          minPaceSPerKm: test.openingMinPaceSPerKm,
        });
      if (test?.nonSlowingKm) items.push({ kind: 'test_pacing', segmentIndex });
      items.push({ kind: 'test_effort', segmentIndex }, { kind: 'test_conditions', segmentIndex });
    } else if (trace.purpose !== 'benchmark_test') {
      const hot = zone === 'E' || zone === 'M' || zone === 'T';
      const range = trace.hr_source?.ranges.find((item) => item.zone === zone)?.hr;
      const pace = trace.pace_source?.ranges.find((item) => item.zone === zone);
      const source =
        (target.method === 'heart_rate' ? trace.hr_source?.source : pace?.source) ?? 'plan_segment';
      items.push({
        kind: 'target',
        segmentIndex,
        target,
        source,
        evidence: 'app_rule',
        hotHr:
          hot && range && trace.hr_source && (range.minBpm !== null || range.maxBpm !== null)
            ? { range: { min: range.minBpm, max: range.maxBpm }, source: trace.hr_source.source }
            : null,
      });
    }
  }
  return { version: 1, items };
}

type Match =
  | { status: 'matched'; workout: WorkoutAssessmentSnapshot }
  | { status: 'unmatched'; reason: UnmatchedWorkoutReason };

export function matchWorkout(
  candidates: readonly WorkoutAssessmentSnapshot[],
  evidence: WorkoutTypeEvidence | undefined,
  durationS: number,
): Match {
  const missing = (reason: UnmatchedWorkoutReason): Match => ({ status: 'unmatched', reason });
  if (!evidence) return missing('missing_workout_type');
  const sameType = candidates.filter(
    ({ type, segments }) =>
      type === evidence.type &&
      (evidence.testDistanceM === undefined ||
        segments.some(
          ({ zone, distanceM }) => zone === 'test' && distanceM === evidence.testDistanceM,
        )),
  );
  if (!sameType.length) return missing('no_candidate');
  if (durationS <= 0 || sameType.some((item) => item.durationS === null))
    return missing('missing_duration');
  if (sameType.length === 1) return { status: 'matched', workout: sameType[0]! };
  const ranked = sameType
    .map((workout) => ({ workout, delta: Math.abs(workout.durationS! - durationS) }))
    .sort((a, b) => a.delta - b.delta);
  return ranked[0]!.delta === ranked[1]!.delta
    ? missing('duration_tie')
    : { status: 'matched', workout: ranked[0]!.workout };
}

interface Input {
  readonly workout: WorkoutAssessmentSnapshot;
  readonly metrics: ActivityMetricsV1;
  readonly distanceM: number;
  readonly fit?: FitActivity;
  readonly measuredHrMax?: number;
  readonly confirmedEffort?: boolean;
  readonly conditions?: TestConditions;
}

type Evaluation = Omit<Result, 'scope'>;
type Range = { min: number | null; max: number | null };

// Phép trừ hai mốc timer có thể mất nhiều chữ số hơn phép so trực tiếp.
const COMPARISON_ROUNDOFF = 1e-9;

function above(actual: number, boundary: number): boolean {
  return actual - boundary > COMPARISON_ROUNDOFF;
}

function rangeResult(
  actual: number | null,
  threshold: Range,
  missing: string,
): Pick<Result, 'actual' | 'threshold' | 'status' | 'reason'> {
  if (actual === null || (threshold.min === null && threshold.max === null))
    return { actual, threshold, status: 'insufficient_data', reason: missing };
  const pass =
    (threshold.min === null || !above(threshold.min, actual)) &&
    (threshold.max === null || !above(actual, threshold.max));
  return {
    actual,
    threshold,
    status: pass ? 'pass' : 'fail',
    reason: pass ? 'Trong ngưỡng.' : 'Ngoài ngưỡng.',
  };
}

function testEffort(
  rpe: number | null,
  measuredHrMax: number | undefined,
  confirmed: boolean,
  hr: ReturnType<ReturnType<typeof workoutMeasurements>['heartRate']>,
): Evaluation {
  const { minRpe, minSecondHalfHrFraction } = BENCHMARK_RULES;
  const base = { code: 'test_effort', evidence: 'app_rule' } as const;
  const rpeResult = (): Evaluation => ({
    ...base,
    unit: 'RPE',
    source: ['checkin_rpe', 'spec §2.2'],
    ...rangeResult(rpe, { min: minRpe, max: null }, 'Thiếu RPE.'),
  });
  const hrThreshold = measuredHrMax === undefined ? null : measuredHrMax * minSecondHalfHrFraction;
  const hrValue = hr.value;
  const hasHrEvidence = hrThreshold !== null && hrValue !== null;
  if (rpe !== null && rpe >= minRpe) return rpeResult();
  if (hasHrEvidence && (rpe === null || !above(hrThreshold, hrValue))) {
    return {
      ...base,
      unit: 'bpm',
      source: ['fit_records', 'measured_hrmax', 'spec §2.2'],
      ...(hr.coverage ? { coverage: hr.coverage } : {}),
      ...rangeResult(
        hr.value,
        { min: hrThreshold, max: null },
        'Thiếu nhịp tim nửa sau đoạn test.',
      ),
    };
  }
  if (rpe !== null) return rpeResult();
  if (confirmed) {
    return {
      ...base,
      unit: 'confirmation',
      source: ['penn_confirmed', 'spec §2.2'],
      actual: true,
      threshold: { confirmed: true },
      status: 'pass',
      reason: 'Penn xác nhận đây là bài hết sức.',
    };
  }
  return {
    ...base,
    unit: 'bpm',
    source: ['fit_records', 'measured_hrmax', 'checkin_rpe', 'spec §2.2'],
    ...(hr.coverage ? { coverage: hr.coverage } : {}),
    ...rangeResult(
      hr.value,
      { min: hrThreshold, max: null },
      'Thiếu bằng chứng gắng sức theo §2.2.',
    ),
  };
}

function testConditions(
  temperature: ActivityMetricsV1['heat']['inputs']['temperature'],
  context: TestConditions | undefined,
): Evaluation {
  const {
    maxTemperatureC: hotAboveC,
    maxUsableTemperatureC: tooHotAboveC,
    minSleepHours,
  } = BENCHMARK_RULES;
  const minLegGymHours = 48; // spec §2.2
  const temperatureC = temperature?.celsius ?? null;
  const legGymHoursBefore = context?.legGymHoursBefore ?? null;
  const sleepHoursNightBefore = context?.sleepHoursNightBefore ?? null;
  const findings: string[] = [];
  const missing: string[] = [];
  const tooHot = temperatureC !== null && temperatureC > tooHotAboveC;
  if (temperatureC === null) missing.push('Thiếu nhiệt độ.');
  else if (tooHot) findings.push('Nhiệt độ vượt 32°C.');
  else if (temperatureC > hotAboveC) findings.push('Nhiệt độ vượt 28°C.');
  if (legGymHoursBefore === null) missing.push('Thiếu thời điểm tập chân gần nhất.');
  else if (legGymHoursBefore < minLegGymHours) findings.push('Có tập chân trong 48 giờ trước.');
  if (sleepHoursNightBefore === null) missing.push('Thiếu thời lượng ngủ đêm trước.');
  else if (sleepHoursNightBefore < minSleepHours) findings.push('Ngủ dưới 6 giờ đêm trước.');
  const status = tooHot
    ? 'fail'
    : findings.length
      ? 'flag'
      : missing.length
        ? 'insufficient_data'
        : 'pass';
  return {
    code: 'test_conditions',
    actual: { temperatureC, legGymHoursBefore, sleepHoursNightBefore },
    unit: '°C/h',
    threshold: { hotAboveC, tooHotAboveC, minLegGymHours, minSleepHours },
    evidence: 'app_rule',
    status,
    source: [
      'spec §2.2',
      ...(temperature ? [temperature.source] : []),
      ...(context ? ['test_conditions_observed'] : []),
    ],
    reason: [...findings, ...missing].join(' ') || 'Điều kiện đã ghi nằm trong ngưỡng.',
  };
}

function targetResult(
  criterion: Target,
  input: Input,
  measured: ReturnType<typeof workoutMeasurements>,
): Evaluation {
  const { workout, metrics } = input;
  const { segmentIndex, target, hotHr, source, evidence } = criterion;
  const zone = workout.segments[segmentIndex]?.zone;
  const actual = measured.measures[segmentIndex];
  const temperature = metrics.heat.inputs.temperature;
  const changeToHr =
    temperature !== null &&
    temperature.celsius > BENCHMARK_RULES.maxTemperatureC &&
    (zone === 'E' || zone === 'M' || zone === 'T');
  const base = { source: [source], evidence };
  let result: Evaluation;
  if (changeToHr || target.method === 'heart_rate') {
    const range = changeToHr
      ? hotHr?.range
      : target.method === 'heart_rate'
        ? { min: target.zone.minBpm, max: target.zone.maxBpm }
        : undefined;
    const hr = measured.heartRate(actual?.window);
    result = {
      code: 'target_hr',
      unit: 'bpm',
      evidence: 'app_rule',
      ...(hr.coverage ? { coverage: hr.coverage } : {}),
      source: [
        changeToHr ? 'spec §4' : source,
        'fit_records',
        ...(changeToHr && temperature ? [temperature.source] : []),
        ...(changeToHr && hotHr ? [hotHr.source] : []),
      ],
      ...rangeResult(
        hr.value,
        range ?? { min: null, max: null },
        range ? 'Thiếu mẫu nhịp tim hoặc ranh giới đoạn.' : 'Thiếu vùng nhịp tim đã lưu cho đoạn.',
      ),
    };
  } else if (target.method === 'rpe') {
    const rpe = workout.segments.length === 1 ? metrics.sessionRpe.inputs.rpe : null;
    result = {
      ...base,
      code: 'target_rpe',
      unit: 'RPE',
      source: [source, 'checkin_rpe'],
      ...rangeResult(rpe, { min: target.min, max: target.max }, 'Thiếu RPE đúng phạm vi chấm.'),
    };
  } else {
    const pace =
      actual && actual.distanceM > 0 && actual.durationS > 0
        ? (1000 * actual.durationS) / actual.distanceM
        : null;
    result = {
      ...base,
      code: 'target_pace',
      unit: 's/km',
      source: [source, ...(actual ? [actual.source] : [])],
      ...rangeResult(
        pace,
        { min: target.pace.fastS, max: target.pace.slowS },
        'Thiếu pace hoặc ranh giới đoạn.',
      ),
    };
  }
  if (temperature === null) result.reason += ' Thiếu nhiệt độ. Giữ mục tiêu đã lưu.';
  if (changeToHr) result.reason += ' Chấm theo vùng nhịp tim vì nhiệt độ trên 28°C.';
  return result;
}

export function compareWorkout(input: Input): Result[] {
  const { workout, metrics, distanceM, fit, conditions, measuredHrMax, confirmedEffort } = input;
  const measured = workoutMeasurements(workout, metrics, distanceM, fit);
  return workout.criteria.items.map((criterion): Result => {
    const { segmentIndex } = criterion;
    const window = measured.measures[segmentIndex]?.window;
    const test = criterion.kind !== 'target';
    const scope: Result['scope'] =
      !test && workout.segments.length === 1
        ? { kind: 'workout' }
        : {
            kind: test ? 'test_segment' : 'segment',
            segmentIndex,
            fromS: window?.fromS ?? null,
            toS: window?.toS ?? null,
          };
    if (criterion.kind === 'target') return { scope, ...targetResult(criterion, input, measured) };
    if (criterion.kind === 'test_effort') {
      const hr = measured.heartRate(
        window && { fromS: (window.fromS + window.toS) / 2, toS: window.toS },
      );
      return {
        scope,
        ...testEffort(metrics.sessionRpe.inputs.rpe, measuredHrMax, confirmedEffort === true, hr),
      };
    }
    if (criterion.kind === 'test_conditions')
      return { scope, ...testConditions(metrics.heat.inputs.temperature, conditions) };
    const count = Math.floor((workout.segments[segmentIndex]?.distanceM ?? 0) / 1000);
    const paces = measured.testKm(
      window,
      criterion.kind === 'test_opening' ? Math.min(1, count) : count,
    );
    const output: Pick<Result, 'scope' | 'unit' | 'source' | 'evidence'> = {
      scope,
      unit: 's/km',
      source: ['workout_criteria', 'fit_records'],
      evidence: 'app_rule',
    };
    if (criterion.kind === 'test_opening')
      return {
        ...output,
        code: 'test_opening',
        ...rangeResult(
          paces[0] ?? null,
          { min: criterion.minPaceSPerKm, max: null },
          'Thiếu km đầu của đoạn test.',
        ),
      };
    const slowed = paces.some((pace, index) => index > 0 && above(pace, paces[index - 1]!));
    const status = slowed
      ? 'fail'
      : count >= 2 && paces.length === count
        ? 'pass'
        : 'insufficient_data';
    return {
      ...output,
      code: 'test_pacing',
      actual: paces.length ? paces : null,
      threshold: { relation: 'non_increasing' },
      status,
      reason:
        status === 'pass'
          ? 'Các km sau nhanh bằng hoặc hơn km trước.'
          : slowed
            ? 'Có km chậm hơn km liền trước.'
            : 'Thiếu các km đầy đủ trong đoạn test.',
    };
  });
}
