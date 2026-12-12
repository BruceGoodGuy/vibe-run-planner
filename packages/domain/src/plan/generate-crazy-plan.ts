import {
  err,
  ok,
  type CrazyPlanPreview,
  type CrazyPlanSnapshot,
  type LocalDate,
  type Result,
} from '@run-planner/contracts';
import { checkBenchmarkValidity } from '../benchmark/validity';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { ENGINE_VERSION } from '../engine-version';
import { computeGoal, GOAL_RULES } from '../goal/goal';
import { addDays, daysBetween } from '../local-date';
import { trainingPaces } from '../vdot/training-paces';
import { vdotFromPerformance } from '../vdot/vdot';
import { hrZones } from '../zones/hr-zones';
import { CRAZY_PROGRESS_SUPPRESS_FLAGS, CRAZY_RETEST_FLAGS } from './crazy-benchmark-flags';
import {
  distanceRules,
  STANDARD_PLAN_RULES as rules,
  taperStages,
  type CalendarWeek,
  type TrainingPeriod,
} from './plan-calendar';
import type { ReviseDraft, StandardPlanError } from './generate-standard-plan';
import { scheduleWeeks, traceWeeks, type StandardPlanWeek } from './schedule-weeks';
import { averageWeeklyKm, trainingWeek } from './standard-plan';
import type { PaceContext } from './workouts';

export const MIN_CRAZY_DAYS = 7;

export interface CrazyPlan extends Omit<CrazyPlanPreview, 'weeks' | 'taper'> {
  readonly weeks: readonly StandardPlanWeek[];
  readonly taper: {
    readonly startDate: LocalDate;
    readonly referenceWeekM: number;
    readonly stages: readonly TrainingPeriod[];
  };
}

export type CrazyPlanError =
  | Exclude<StandardPlanError, { code: 'STANDARD_PLAN_TOO_SHORT' }>
  | {
      readonly code: 'CRAZY_TOO_LONG';
      readonly branch: 'use_standard';
      readonly suggestion: 'standard';
    };

/** Giữ ngày bắt đầu của từng bậc; khi tạo sát ngày đua chỉ lấy phần còn lại. */
function remainingTaper(snapshot: CrazyPlanSnapshot, days: number): TrainingPeriod[] {
  return taperStages(snapshot.race.date, days).flatMap((stage) =>
    stage.endDate < snapshot.today
      ? []
      : [
          {
            ...stage,
            startDate: stage.startDate < snapshot.today ? snapshot.today : stage.startDate,
          },
        ],
  );
}

function* crazyCalendar(
  snapshot: CrazyPlanSnapshot,
  taper: readonly TrainingPeriod[],
): Generator<CalendarWeek> {
  const taperStart = taper[0]!.startDate;
  for (let index = 0; ; index += 1) {
    const week = trainingWeek(snapshot, index);
    if (!week) return;
    const periods: TrainingPeriod[] = [];
    if (week.startDate < taperStart) {
      const mixed = week.endDate >= taperStart;
      periods.push({
        phase: mixed ? 'build' : 'peak',
        startDate: week.startDate,
        endDate: mixed ? addDays(taperStart, -1) : week.endDate,
        volumeFraction: 1,
      });
    }
    for (const stage of taper) {
      if (week.startDate > stage.endDate || week.endDate < stage.startDate) continue;
      periods.push({
        ...stage,
        startDate: week.startDate > stage.startDate ? week.startDate : stage.startDate,
        endDate: week.endDate < stage.endDate ? week.endDate : stage.endDate,
      });
    }
    yield { ...week, periods, recovery: false };
  }
}

function blocksFor(
  today: LocalDate,
  race: LocalDate,
  taper: LocalDate,
  test: LocalDate | undefined,
  easyOnly: boolean,
): CrazyPlan['blocks'] {
  const blocks: CrazyPlan['blocks'] = [];
  let startDate = today;
  if (test) {
    if (test > today) blocks.push({ kind: 'easy', startDate: today, endDate: addDays(test, -1) });
    const endDate = addDays(test, 1);
    blocks.push({ kind: 'test_recovery', startDate: test < today ? today : test, endDate });
    startDate = addDays(endDate, 1);
  }
  if (startDate < taper) {
    blocks.push({ kind: easyOnly ? 'easy' : 'build', startDate, endDate: addDays(taper, -1) });
  }
  blocks.push({ kind: 'taper', startDate: taper, endDate: addDays(race, -1) });
  blocks.push({ kind: 'race', startDate: race, endDate: race });
  return blocks;
}

/** Xét mốc trước khi chọn lịch; Worker dùng cùng quy tắc chọn mặc định. */
export function assessCrazyBenchmark({
  benchmark,
  today,
  parQPositive,
}: Pick<CrazyPlanSnapshot, 'benchmark' | 'today' | 'parQPositive'>) {
  const validity = benchmark ? checkBenchmarkValidity(benchmark, today) : null;
  const flags = [...(validity?.flags ?? [])];
  const performance =
    benchmark && validity?.usable && !parQPositive ? vdotFromPerformance(benchmark) : null;
  const vdot = performance?.ok ? performance.value.vdot : null;
  const flaggedForRetest = flags.some(({ code }) => CRAZY_RETEST_FLAGS.has(code));
  const recommendedChoice: CrazyPlan['benchmark']['recommendedChoice'] = parQPositive
    ? null
    : vdot === null || flaggedForRetest
      ? 'retest'
      : 'reuse';
  return { flags, vdot, recommendedChoice };
}

/** T15 (spec §4.2). Kết quả test trong tương lai không được dùng để ước tính pace hay mục tiêu. */
export function generateCrazyPlan<E = never>(
  snapshot: CrazyPlanSnapshot,
  revise?: ReviseDraft<E>,
): Result<CrazyPlan, CrazyPlanError | E> {
  const { today, race, benchmark, benchmarkChoice, availability, parQPositive } = snapshot;
  const daysToRace = daysBetween(today, race.date);
  if (daysToRace <= 0) return err({ code: 'RACE_NOT_IN_FUTURE' });
  const distance = distanceRules(race.distanceM);
  if (!distance) return err({ code: 'UNSUPPORTED_DISTANCE' });
  if (daysToRace >= distance.minimumWeeks * 7) {
    return err({ code: 'CRAZY_TOO_LONG', branch: 'use_standard', suggestion: 'standard' });
  }
  if (availability.length === 0) return err({ code: 'NO_AVAILABLE_TRAINING_DAY' });

  const branch = daysToRace < MIN_CRAZY_DAYS ? 'taper_only' : 'crazy';
  const avgWeeklyKm = averageWeeklyKm(snapshot.weeklyKm);
  const baselineM = Math.floor(avgWeeklyKm * 1000);
  if (baselineM === 0) return err({ code: 'NO_TRAINING_VOLUME' });
  const taper = remainingTaper(snapshot, distance.taperDays);
  const taperStart = taper[0]!.startDate;
  const { flags, vdot, recommendedChoice } = assessCrazyBenchmark(snapshot);
  let reusable: PaceContext | null = null;
  if (benchmark && vdot !== null) {
    const paces = trainingPaces(vdot);
    if (!paces.ok) return err({ code: paces.error });
    reusable = { benchmark, paces: paces.value };
  }
  const zones = hrZones(snapshot.heartRate);
  const hr = zones.ok ? zones.value : null;
  const earliestTest = addDays(today, 1);
  const latestTest = addDays(taperStart, -2);
  const testDistanceM = avgWeeklyKm < rules.benchmarkShortBelowKm ? 3000 : 5000;
  const acceptedTestDate = reusable ? snapshot.completedTestDate : undefined;
  const schedule = (
    pace: PaceContext | null,
    scheduledTestDistanceM: 0 | 3000 | 5000,
    completedTest?: LocalDate,
  ) =>
    scheduleWeeks({
      snapshot,
      layout: {
        weeks: crazyCalendar(snapshot, taper),
        taper,
        crazy: { earliestTest, latestTest, ...(completedTest ? { completedTest } : {}) },
      },
      rules,
      pace,
      hr,
      baselineM,
      longMaxMinutes: distance.longMaxMinutes,
      testDistanceM: scheduledTestDistanceM,
    });
  const trial =
    !parQPositive &&
    branch === 'crazy' &&
    earliestTest <= latestTest &&
    !acceptedTestDate &&
    (benchmarkChoice === 'retest' || !reusable)
      ? schedule(null, testDistanceM)
      : null;
  if (trial && !trial.ok && trial.error.code !== 'BENCHMARK_TEST_UNSCHEDULABLE') return trial;
  const pace = trial?.ok ? null : reusable;
  if (pace && !hr) return err({ code: 'MISSING_HR_REFERENCE' });
  const completedTest =
    pace &&
    (pace.benchmark.date === today || pace.benchmark.date === acceptedTestDate) &&
    daysBetween(pace.benchmark.date, today) <= 1 &&
    daysBetween(pace.benchmark.date, taperStart) >= 2
      ? pace.benchmark.date
      : undefined;
  const scheduled = trial?.ok ? trial : schedule(pace, 0, completedTest);
  if (!scheduled.ok) return scheduled;
  const workouts = scheduled.value.weeks.flatMap((week) => week.workouts);
  if (workouts.length === 0) return err({ code: 'NO_TRAINING_VOLUME' });
  const testWorkout = workouts.find(({ purpose }) => purpose === 'benchmark_test');
  const revised = revise?.({
    ...scheduled.value,
    pace,
    crazy: { testDate: testWorkout?.date ?? completedTest ?? null },
  });
  if (revised && !revised.ok) return revised;
  const { weeks, referenceWeekM } = revised?.value ?? scheduled.value;
  let benchmarkPreview: CrazyPlan['benchmark'] = {
    status: pace ? 'reuse' : 'none',
    flags,
    recommendedChoice,
  };
  if (testWorkout) {
    benchmarkPreview = {
      status: 'test_scheduled',
      flags,
      recommendedChoice,
      test: {
        date: testWorkout.date,
        distanceM: testDistanceM,
      },
    };
  }

  let goal: CrazyPlan['goal'] = null;
  let goalUnavailableReason: CrazyPlan['goalUnavailableReason'] = null;
  if (race.distanceM === MARATHON_M && snapshot.longestRunKm < GOAL_RULES.longRunMinMarathonKm) {
    goalUnavailableReason = 'CRAZY_MARATHON_FINISH_ONLY';
  } else if (pace) {
    const progressSuppressionReason =
      taperStart === today
        ? 'PROGRESS_SUPPRESSED_TAPER_ONLY'
        : flags.some(({ code }) => CRAZY_PROGRESS_SUPPRESS_FLAGS.has(code))
          ? 'PROGRESS_SUPPRESSED_BENCHMARK_NOT_FRESH'
          : revised?.value.lighter
            ? 'PROGRESS_SUPPRESSED_EDITED_PLAN'
            : undefined;
    const computed = computeGoal(
      {
        benchmark: pace.benchmark,
        race,
        mode: 'crazy',
        training4w: { avgWeeklyKm, longestRunKm: snapshot.longestRunKm },
        ...(progressSuppressionReason ? { progressSuppressionReason } : {}),
      },
      acceptedTestDate ?? today,
    );
    if (computed.ok) goal = computed.value;
    else if (computed.error === 'MARATHON_BENCHMARK_DISTANCE')
      goalUnavailableReason = computed.error;
    else return err({ code: computed.error });
  }

  return ok({
    engineVersion: ENGINE_VERSION,
    branch,
    daysToRace,
    avgWeeklyKm,
    status: testWorkout ? 'benchmark_pending' : pace ? 'crazy' : 'easy_only',
    advisory: parQPositive ? 'CONSULT_DOCTOR' : testWorkout ? 'REGENERATE_AFTER_TEST' : null,
    benchmark: benchmarkPreview,
    qualityWeeks: weeks.filter(({ qualityWeek }) => qualityWeek).length,
    goal,
    goalUnavailableReason,
    suggestedRaceDistanceM:
      goalUnavailableReason === 'CRAZY_MARATHON_FINISH_ONLY' ? HALF_MARATHON_M : null,
    blocks: blocksFor(
      today,
      race.date,
      taperStart,
      testWorkout?.date ?? completedTest,
      !testWorkout && !pace,
    ),
    weeks: traceWeeks(weeks, snapshot, pace, hr, completedTest),
    taper: { startDate: taperStart, referenceWeekM, stages: taper },
    race: { date: race.date, distanceM: race.distanceM, notes: ['STOP_HEAVY_LEG_GYM'] },
  });
}
