import {
  err,
  ok,
  type GoalBreakdown,
  type GoalProgressSuppressionReason,
  type LocalDate,
  type PlanPreparationSnapshot,
  type Result,
} from '@run-planner/contracts';
import { checkBenchmarkValidity, type BenchmarkFlag } from '../benchmark/validity';
import { ENGINE_VERSION } from '../engine-version';
import { computeGoal, type GoalError } from '../goal/goal';
import { daysBetween } from '../local-date';
import { trainingPaces } from '../vdot/training-paces';
import { vdotFromPerformance, type VdotError } from '../vdot/vdot';
import { hrZones } from '../zones/hr-zones';
import {
  distanceRules,
  planCalendar,
  STANDARD_PLAN_RULES as rules,
  taperStages,
  type TrainingPeriod,
} from './plan-calendar';
import {
  scheduleWeeks,
  traceWeeks,
  type ScheduleError,
  type StandardPlanWeek,
  type WeekDraft,
} from './schedule-weeks';
import { averageWeeklyKm } from './standard-plan';
import type { PaceContext } from './workouts';
import type { HrZones } from '../zones/hr-zones';

export type { StandardPlanWeek } from './schedule-weeks';

export interface StandardPlan {
  readonly engineVersion: number;
  readonly status: 'standard' | 'benchmark_pending' | 'easy_only';
  readonly advisory: 'CONSULT_DOCTOR' | 'REGENERATE_AFTER_TEST' | null;
  readonly avgWeeklyKm: number;
  readonly benchmarkFlags: readonly BenchmarkFlag[];
  readonly qualityWeeks: number;
  readonly goal: GoalBreakdown | null;
  readonly goalUnavailableReason: 'MARATHON_BENCHMARK_DISTANCE' | null;
  readonly weeks: readonly StandardPlanWeek[];
  readonly taper: {
    readonly startDate: LocalDate;
    readonly referenceWeekM: number;
    readonly stages: readonly TrainingPeriod[];
  };
  readonly race: {
    readonly date: LocalDate;
    readonly distanceM: number;
    readonly notes: readonly 'STOP_HEAVY_LEG_GYM'[];
  };
}

export type StandardPlanError =
  | {
      readonly code:
        | GoalError
        | VdotError
        | 'MISSING_HR_REFERENCE'
        | 'NO_AVAILABLE_TRAINING_DAY'
        | 'NO_TRAINING_VOLUME';
    }
  | {
      readonly code: 'STANDARD_PLAN_TOO_SHORT';
      readonly minimumWeeks: number;
      readonly suggestion: 'crazy';
    }
  | ScheduleError;

/** Lịch đã xếp bài, trước khi tính mục tiêu và trace. */
export interface PlanDraft {
  readonly weeks: readonly WeekDraft[];
  readonly referenceWeekM: number;
  readonly pace: PaceContext | null;
  /** Chỉ có ở lịch Crazy: ngày test đã xếp hoặc vừa chạy, để tính mốc taper. */
  readonly crazy: { readonly testDate: LocalDate | null } | null;
}

/** Sửa lịch đã xếp (T26). `lighter`: có bài nặng nhẹ hơn bài gốc. */
export type ReviseDraft<E> = (
  draft: PlanDraft,
) => Result<Pick<PlanDraft, 'weeks' | 'referenceWeekM'> & { readonly lighter: boolean }, E>;

/** T14 (spec §1.1, §2–4, §10). Race, dữ liệu nguồn và giờ đồng hồ do phía gọi cung cấp. */
export function generateStandardPlan<E = never>(
  snapshot: PlanPreparationSnapshot,
  revise?: ReviseDraft<E>,
): Result<StandardPlan, StandardPlanError | E> {
  const { today, race, benchmark, parQPositive, availability } = snapshot;
  const daysToRace = daysBetween(today, race.date);
  if (daysToRace <= 0) return err({ code: 'RACE_NOT_IN_FUTURE' });
  const distance = distanceRules(race.distanceM);
  if (!distance) return err({ code: 'UNSUPPORTED_DISTANCE' });
  if (daysToRace < distance.minimumWeeks * 7) {
    return err({
      code: 'STANDARD_PLAN_TOO_SHORT',
      minimumWeeks: distance.minimumWeeks,
      suggestion: 'crazy',
    });
  }
  if (availability.length === 0) return err({ code: 'NO_AVAILABLE_TRAINING_DAY' });

  const avgWeeklyKm = averageWeeklyKm(snapshot.weeklyKm);
  const baselineM = Math.floor(avgWeeklyKm * 1000);
  if (baselineM === 0) return err({ code: 'NO_TRAINING_VOLUME' });
  const validity = benchmark ? checkBenchmarkValidity(benchmark, today) : null;
  const benchmarkFlags = validity?.flags ?? [];
  const zones = hrZones(snapshot.heartRate);
  const hr = zones.ok ? zones.value : null;
  let pace: PaceContext | null = null;
  if (benchmark && validity?.usable) {
    const prepared = benchmarkPaces(benchmark);
    if (prepared.ok) pace = prepared.value;
    else if (!parQPositive || prepared.error.stage === 'paces')
      return err({ code: prepared.error.code });
  }
  // Chế độ Cơ bản (T59) chạy theo pace ước lượng, không có vùng nhịp tim.
  const basic = snapshot.planMode === 'basic';
  if (pace && !hr && !parQPositive && !basic) return err({ code: 'MISSING_HR_REFERENCE' });
  // Chế độ Cơ bản: mốc tự khai vẫn cần một buổi test xác nhận ở tuần 2 (spec §1.3).
  const confirmTest = basic && snapshot.paceBasis === 'self_reported_result';
  const testDistanceM =
    parQPositive || (pace && !confirmTest)
      ? 0
      : avgWeeklyKm < rules.benchmarkShortBelowKm
        ? 3000
        : 5000;
  const taper = taperStages(race.date, distance.taperDays);
  const calendar = [...planCalendar(snapshot, taper, parQPositive)];
  const second = calendar[1];
  const secondWeekTrains =
    second !== undefined &&
    !second.recovery &&
    second.periods.every(({ phase }) => phase !== 'taper');
  const scheduled = scheduleWeeks({
    snapshot,
    layout: { weeks: calendar, taper },
    rules,
    pace,
    hr,
    baselineM,
    longMaxMinutes: distance.longMaxMinutes,
    testDistanceM,
    testWeekIndex: basic && secondWeekTrains ? 1 : 0,
  });
  if (!scheduled.ok) return scheduled;
  const { weeks, referenceWeekM } = scheduled.value;
  if (weeks.every(({ workouts }) => workouts.length === 0))
    return err({ code: 'NO_TRAINING_VOLUME' });
  const revised = revise?.({ weeks, referenceWeekM, pace, crazy: null });
  if (revised && !revised.ok) return revised;
  return finishStandardPlan(snapshot, {
    weeks: revised?.value.weeks ?? weeks,
    referenceWeekM: revised?.value.referenceWeekM ?? referenceWeekM,
    taper,
    avgWeeklyKm,
    benchmarkFlags,
    pace,
    hr,
  });
}

export function benchmarkPaces(benchmark: NonNullable<PlanPreparationSnapshot['benchmark']>) {
  const vdot = vdotFromPerformance(benchmark);
  if (!vdot.ok) return err({ code: vdot.error, stage: 'vdot' as const });
  const paces = trainingPaces(vdot.value.vdot);
  return paces.ok
    ? ok({ benchmark, paces: paces.value })
    : err({ code: paces.error, stage: 'paces' as const });
}

export function finishStandardPlan(
  snapshot: PlanPreparationSnapshot,
  {
    weeks,
    referenceWeekM,
    taper,
    avgWeeklyKm,
    benchmarkFlags,
    pace,
    hr,
    progressSuppressionReason,
  }: {
    weeks: readonly WeekDraft[];
    referenceWeekM: number;
    taper: readonly TrainingPeriod[];
    avgWeeklyKm: number;
    benchmarkFlags: readonly BenchmarkFlag[];
    pace: PaceContext | null;
    hr: HrZones | null;
    progressSuppressionReason?: GoalProgressSuppressionReason;
  },
): Result<StandardPlan, { code: GoalError }> {
  const { today, race, parQPositive } = snapshot;
  const qualityWeeks = weeks.filter(({ qualityWeek }) => qualityWeek).length;
  let goal: GoalBreakdown | null = null;
  let goalUnavailableReason: StandardPlan['goalUnavailableReason'] = null;
  if (pace && !parQPositive) {
    const computed = computeGoal(
      {
        benchmark: pace.benchmark,
        race,
        mode: 'standard',
        training4w: { avgWeeklyKm, longestRunKm: snapshot.longestRunKm },
        ...(progressSuppressionReason ? { progressSuppressionReason } : {}),
      },
      today,
      qualityWeeks,
    );
    if (computed.ok) goal = computed.value;
    else if (computed.error === 'MARATHON_BENCHMARK_DISTANCE')
      goalUnavailableReason = computed.error;
    else return err({ code: computed.error });
  }

  return ok({
    engineVersion: ENGINE_VERSION,
    status: parQPositive ? 'easy_only' : pace ? 'standard' : 'benchmark_pending',
    advisory: parQPositive ? 'CONSULT_DOCTOR' : pace ? null : 'REGENERATE_AFTER_TEST',
    avgWeeklyKm,
    benchmarkFlags,
    qualityWeeks,
    goal,
    goalUnavailableReason,
    weeks: traceWeeks(weeks, snapshot, pace, hr),
    taper: { startDate: taper[0]!.startDate, referenceWeekM, stages: taper },
    race: { date: race.date, distanceM: race.distanceM, notes: ['STOP_HEAVY_LEG_GYM'] },
  });
}
