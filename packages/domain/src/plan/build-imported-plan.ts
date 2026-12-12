import {
  err,
  ok,
  PLAN_IMPORT_DAYS,
  type PlanImportV1,
  PLAN_WORKOUT_ZONES,
  type PlanInstruction,
  type PlanPreparationSnapshot,
  type Result,
} from '@run-planner/contracts';
import { checkBenchmarkValidity } from '../benchmark/validity';
import { addDays, daysBetween } from '../local-date';
import { hrZones } from '../zones/hr-zones';
import {
  benchmarkPaces,
  finishStandardPlan,
  type ReviseDraft,
  type StandardPlan,
} from './generate-standard-plan';
import {
  distanceRules,
  planCalendar,
  STANDARD_PLAN_RULES as rules,
  taperStages,
  taperWeekAverage,
} from './plan-calendar';
import { gymSchedule, type WeekDraft } from './schedule-weeks';
import { averageWeeklyKm, weekdayIndex } from './standard-plan';
import {
  isHardWorkout,
  paceFor,
  pacedSegment,
  type PaceContext,
  type WorkoutDraft,
} from './workouts';

type Path = readonly (string | number)[];
export type ImportError = {
  readonly code:
    | 'IMPORT_BENCHMARK_REQUIRED'
    | 'IMPORT_PAR_Q_POSITIVE'
    | 'MISSING_HR_REFERENCE'
    | 'NO_AVAILABLE_TRAINING_DAY'
    | 'NO_TRAINING_VOLUME'
    | 'STANDARD_PLAN_TOO_SHORT'
    | 'START_DATE_MISMATCH'
    | 'RACE_DISTANCE_MISMATCH'
    | 'RACE_DATE_MISMATCH'
    | 'RACE_TOO_FAR'
    | 'WEEK_COUNT_MISMATCH'
    | 'WORKOUT_DATE_OUTSIDE_WEEK'
    | 'WORKOUT_ZONE_INVALID'
    | 'WORKOUT_ZONE_MISSING'
    | 'STRIDES_LIMIT'
    | 'STEP_DISTANCE_TOO_SMALL'
    | 'IMPORT_GOAL_UNAVAILABLE';
  readonly path: Path;
  readonly minimumWeeks?: number;
  readonly suggestion?: 'crazy';
};

const purpose = {
  easy: 'aerobic_endurance',
  recovery: 'recovery',
  long: 'long_endurance',
  tempo: 'lactate_threshold',
  interval: 'vo2max',
  race_specific: 'race_specific',
} as const;

/** Dựng một bài từ chỉ dẫn. Pace, thời gian hoặc quãng đường còn thiếu do code tính. */
export function buildWorkout(
  run: PlanInstruction,
  pace: PaceContext,
  date: WorkoutDraft['date'],
  phase: WorkoutDraft['phase'],
  longRunWeekday: number,
  path: Path,
): Result<WorkoutDraft, ImportError> {
  const steps = run.steps.flatMap((node, index) => {
    const at = [...path, 'steps', index];
    if (!('repeat' in node)) return [{ step: node, at }];
    const group = node.steps.map((step, i) => ({ step, at: [...at, 'steps', i] }));
    return Array.from({ length: node.repeat }, () => group).flat();
  });
  const segments: WorkoutDraft['segments'][number][] = [];
  let strides = 0;
  for (const { step, at } of steps) {
    const { zone } = step;
    if (!PLAN_WORKOUT_ZONES[run.kind].includes(zone))
      return err({ code: 'WORKOUT_ZONE_INVALID', path: [...at, 'zone'] });
    const range = paceFor(pace, zone);
    const segment =
      'distance_m' in step
        ? pacedSegment(zone, step.distance_m, pace)
        : {
            zone,
            durationS: step.duration_s,
            distanceM: Math.floor((step.duration_s * 1000) / range.slowS),
            target: { method: 'pace' as const, pace: range },
          };
    if (!segment.distanceM)
      return err({ code: 'STEP_DISTANCE_TOO_SMALL', path: [...at, 'duration_s'] });
    if (zone === 'R') {
      strides++;
      if (strides > 4 || segment.durationS > 20) return err({ code: 'STRIDES_LIMIT', path: at });
    }
    segments.push(segment);
  }
  const zones = new Set(segments.map(({ zone }) => zone));
  if (
    (run.kind === 'tempo' && (!zones.has('E') || !zones.has('T'))) ||
    (run.kind === 'interval' && (!zones.has('E') || !zones.has('I'))) ||
    (run.kind === 'race_specific' && (!zones.has('E') || (!zones.has('M') && !zones.has('HM'))))
  )
    return err({ code: 'WORKOUT_ZONE_MISSING', path: [...path, 'steps'] });
  const draft: WorkoutDraft = {
    date,
    title: run.title,
    phase,
    purpose: strides ? 'running_economy' : purpose[run.kind],
    hard: false,
    segments,
    distanceM: segments.reduce((sum, step) => sum + (step.distanceM ?? 0), 0),
    durationS: segments.reduce((sum, step) => sum + step.durationS, 0),
    adjustments: [],
  };
  return ok({ ...draft, hard: isHardWorkout(draft, longRunWeekday) });
}

export function buildImportedPlan<E = never>(
  snapshot: PlanPreparationSnapshot,
  document: PlanImportV1,
  revise?: ReviseDraft<E>,
): Result<StandardPlan, ImportError | E> {
  const { today, race, benchmark, availability } = snapshot;
  const days = daysBetween(today, race.date);
  const distance = distanceRules(race.distanceM);
  if (!distance || document.goal.distance_m !== race.distanceM)
    return err({ code: 'RACE_DISTANCE_MISMATCH', path: ['goal', 'distance_m'] });
  if (document.goal.race_date !== race.date)
    return err({ code: 'RACE_DATE_MISMATCH', path: ['goal', 'race_date'] });
  if (days < distance.minimumWeeks * 7)
    return err({
      code: 'STANDARD_PLAN_TOO_SHORT',
      path: ['goal', 'race_date'],
      minimumWeeks: distance.minimumWeeks,
      suggestion: 'crazy',
    });
  if (days > 182) return err({ code: 'RACE_TOO_FAR', path: ['goal', 'race_date'] });
  if (document.start_date !== today)
    return err({ code: 'START_DATE_MISMATCH', path: ['start_date'] });
  if (snapshot.parQPositive) return err({ code: 'IMPORT_PAR_Q_POSITIVE', path: [] });
  if (!availability.length) return err({ code: 'NO_AVAILABLE_TRAINING_DAY', path: [] });
  const avgWeeklyKm = averageWeeklyKm(snapshot.weeklyKm);
  const baselineM = Math.floor(avgWeeklyKm * 1000);
  if (!baselineM) return err({ code: 'NO_TRAINING_VOLUME', path: [] });
  const hr = hrZones(snapshot.heartRate);
  if (!hr.ok) return err({ code: 'MISSING_HR_REFERENCE', path: [] });
  const validity = benchmark && checkBenchmarkValidity(benchmark, today);
  if (!benchmark || !validity || !validity.usable)
    return err({ code: 'IMPORT_BENCHMARK_REQUIRED', path: [] });
  const pace = benchmarkPaces(benchmark);
  if (!pace.ok) return err({ code: 'IMPORT_BENCHMARK_REQUIRED', path: [] });

  const taper = taperStages(race.date, distance.taperDays);
  const calendar = [...planCalendar(snapshot, taper, false)];
  if (calendar.length !== document.weeks.length)
    return err({ code: 'WEEK_COUNT_MISMATCH', path: ['weeks'] });
  const weeks: WeekDraft[] = [];
  const normalM: number[] = [];
  for (const [i, { slots, ...week }] of calendar.entries()) {
    const monday = addDays(week.startDate, -weekdayIndex(week.startDate));
    const workouts: WorkoutDraft[] = [];
    for (const [j, run] of document.weeks[i]!.workouts.entries()) {
      const path = ['weeks', i, 'workouts', j];
      const date = addDays(monday, PLAN_IMPORT_DAYS.indexOf(run.day));
      const period = week.periods.find(
        ({ startDate, endDate }) => date >= startDate && date <= endDate,
      );
      if (!period) return err({ code: 'WORKOUT_DATE_OUTSIDE_WEEK', path: [...path, 'day'] });
      const workout = buildWorkout(
        run,
        pace.value,
        date,
        period.phase,
        snapshot.longRunWeekday,
        path,
      );
      if (!workout.ok) return workout;
      workouts.push(workout.value);
    }
    workouts.sort((a, b) => a.date.localeCompare(b.date));
    const distanceM = workouts.reduce((sum, run) => sum + run.distanceM, 0);
    const fullWeekDistanceM = slots.length
      ? (distanceM * availability.length) / slots.length
      : (weeks.at(-1)?.fullWeekDistanceM ?? baselineM);
    const taperWeek = week.periods.some(({ phase }) => phase === 'taper');
    if (!taperWeek && !week.recovery && slots.length) normalM.push(fullWeekDistanceM);
    weeks.push({
      ...week,
      distanceM,
      fullWeekDistanceM,
      fullWeekTargetM: Math.floor(fullWeekDistanceM),
      workouts,
      gym: gymSchedule(calendar[i]!, snapshot, rules),
      // §3.4 định nghĩa tuần chất lượng theo mẫu bài engine xếp, nên plan import không được cộng.
      qualityWeek: false,
    });
  }
  const referenceWeekM = taperWeekAverage(normalM, baselineM);
  const revised = revise?.({ weeks, referenceWeekM, pace: pace.value, crazy: null });
  if (revised && !revised.ok) return revised;
  const result = finishStandardPlan(snapshot, {
    weeks: revised?.value.weeks ?? weeks,
    referenceWeekM: revised?.value.referenceWeekM ?? referenceWeekM,
    taper,
    avgWeeklyKm,
    benchmarkFlags: validity.flags,
    pace: pace.value,
    hr: hr.value,
    progressSuppressionReason: 'PROGRESS_SUPPRESSED_IMPORTED_PLAN',
  });
  return result.ok ? result : err({ code: 'IMPORT_GOAL_UNAVAILABLE', path: ['goal'] });
}
