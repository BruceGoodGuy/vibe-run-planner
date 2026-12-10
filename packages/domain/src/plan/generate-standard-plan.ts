import {
  err,
  ok,
  type GoalBreakdown,
  type LocalDate,
  type PlanPreparationSnapshot,
  type Result,
} from '@run-planner/contracts';
import { checkBenchmarkValidity, type BenchmarkFlag } from '../benchmark/validity';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { ENGINE_VERSION } from '../engine-version';
import { computeGoal, type GoalError } from '../goal/goal';
import { addDays, daysBetween } from '../local-date';
import { trainingPaces } from '../vdot/training-paces';
import { vdotFromPerformance, type VdotError } from '../vdot/vdot';
import { hrZones, type HrZones } from '../zones/hr-zones';
import {
  distanceRules,
  nextNormalTarget,
  planCalendar,
  STANDARD_PLAN_RULES as rules,
  taperStages,
  volumeCeiling,
  type CalendarWeek,
  type TrainingPeriod,
} from './plan-calendar';
import { averageWeeklyKm, weekdayIndex } from './standard-plan';
import {
  benchmarkWorkout,
  easyWorkout,
  placementAdjustment,
  qualityWorkout,
  traceWorkout,
  type PaceContext,
  type RunSlot,
  type StandardWorkout,
  type WorkoutDraft,
} from './workouts';

interface ScheduledWeek extends Omit<CalendarWeek, 'slots'> {
  readonly fullWeekTargetM: number;
  readonly fullWeekDistanceM: number;
  readonly distanceM: number;
  readonly qualityWeek: boolean;
  readonly gym: readonly { date: LocalDate; kind: 'legs' | 'upper' }[];
}

export interface StandardPlanWeek extends ScheduledWeek {
  readonly workouts: readonly StandardWorkout[];
}

export interface StandardPlan {
  readonly engineVersion: number;
  readonly status: 'standard' | 'benchmark_pending' | 'easy_only';
  readonly advisory: 'CONSULT_DOCTOR' | 'REGENERATE_AFTER_TEST' | null;
  readonly avgWeeklyKm: number;
  readonly benchmarkFlags: readonly BenchmarkFlag[];
  readonly qualityWeeks: number;
  readonly goal: GoalBreakdown | null;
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
  | {
      readonly code: 'BENCHMARK_TEST_UNSCHEDULABLE' | 'TAPER_VOLUME_UNSCHEDULABLE';
      readonly date: LocalDate;
    };

interface WeekDraft extends ScheduledWeek {
  readonly workouts: readonly WorkoutDraft[];
}

function gymSchedule(week: CalendarWeek, snapshot: PlanPreparationSnapshot): ScheduledWeek['gym'] {
  const sessions: { date: LocalDate; kind: 'legs' | 'upper' }[] = [];
  const firstWeekday = weekdayIndex(week.startDate);
  for (let offset = 0; offset <= daysBetween(week.startDate, week.endDate); offset += 1) {
    const weekday = ((firstWeekday + offset) % 7) + 1;
    const date = addDays(week.startDate, offset);
    if (
      snapshot.legGymWeekdays.includes(weekday) &&
      daysBetween(date, snapshot.race.date) > rules.legGymStopDays
    ) {
      sessions.push({ date, kind: 'legs' });
    }
    if (snapshot.upperGymWeekdays.includes(weekday)) sessions.push({ date, kind: 'upper' });
  }
  return sessions;
}

function runSlots(
  week: CalendarWeek,
  period: TrainingPeriod,
  snapshot: PlanPreparationSnapshot,
  pace: PaceContext | null,
  longMaxMinutes: number | null,
  previousHard: readonly LocalDate[],
  allowHeavyLong: boolean,
): RunSlot[] {
  return week.slots
    .filter(({ date }) => date >= period.startDate && date <= period.endDate)
    .map(({ date, maxMinutes }): RunSlot => {
      const long = week.slots.length > 1 && weekdayIndex(date) + 1 === snapshot.longRunWeekday;
      const heavyLong =
        long && allowHeavyLong && !placementAdjustment(date, previousHard, snapshot);
      const longCap = heavyLong ? (longMaxMinutes ?? maxMinutes) : rules.heavyLongMinutes;
      const minutes = long
        ? Math.min(maxMinutes, longCap, longMaxMinutes ?? maxMinutes)
        : maxMinutes;
      return {
        date,
        maxMinutes: pace ? minutes : Math.max(1, Math.floor(minutes * period.volumeFraction)),
        phase: period.phase,
        long,
        capacityM: pace ? Math.floor((minutes * 60_000) / pace.paces.easy.slowS) : Infinity,
      };
    });
}

function allocate(
  slots: readonly RunSlot[],
  budgetM: number,
  firstTestM: number,
): { slot: RunSlot; distanceM: number }[] {
  const runs = slots.map((slot) => ({ slot, distanceM: 0 }));
  const test = firstTestM > 0 ? runs[0] : undefined;
  if (test) test.distanceM = firstTestM;
  let remaining = budgetM - (test?.distanceM ?? 0);
  const long = runs.find((run) => run.slot.long && run !== test);
  if (long) {
    long.distanceM = Math.min(
      remaining,
      long.slot.capacityM,
      Math.floor((budgetM * rules.longPercent) / 100),
    );
    remaining -= long.distanceM;
  }
  let active = runs.filter((run) => run !== long);
  while (remaining > 0 && active.length > 0) {
    const share = Math.ceil(remaining / active.length);
    for (const run of active) {
      const meters = Math.min(remaining, share, run.slot.capacityM - run.distanceM);
      run.distanceM += meters;
      remaining -= meters;
    }
    active = active.filter(({ slot, distanceM }) => distanceM < slot.capacityM);
  }
  if (long) {
    const otherM = budgetM - remaining - long.distanceM;
    const longLimit =
      long.slot.phase === 'taper'
        ? long.slot.capacityM
        : Math.floor((otherM * rules.longPercent) / (100 - rules.longPercent));
    long.distanceM = Math.min(longLimit, long.slot.capacityM, long.distanceM + remaining);
  }
  return runs;
}

function assignQuality(
  runs: readonly { slot: RunSlot; distanceM: number }[],
  workouts: WorkoutDraft[],
  week: CalendarWeek,
  weekDistanceM: number,
  pace: PaceContext,
  snapshot: PlanPreparationSnapshot,
  previousHard: readonly LocalDate[],
): boolean {
  if (week.recovery) return false;
  const phase = week.periods[0]?.phase;
  const secondary =
    phase === 'build' || snapshot.race.distanceM < HALF_MARATHON_M
      ? 'I'
      : snapshot.race.distanceM === MARATHON_M
        ? 'M'
        : 'HM';
  const kinds =
    phase === 'base' || week.partial || workouts.length <= 3
      ? (['T'] as const)
      : (['T', secondary] as const);
  const hardDates = [
    ...previousHard,
    ...workouts.filter(({ hard }) => hard).map(({ date }) => date),
  ];
  let delivered = 0;
  for (const kind of kinds) {
    if (hardDates.length - previousHard.length >= 2) break;
    let rejected: { index: number; reason: WorkoutDraft['adjustments'][number] } | undefined;
    for (const [index, { slot, distanceM }] of runs.entries()) {
      const current = workouts[index]!;
      if (slot.long || current.purpose !== 'aerobic_endurance') continue;
      const reason = placementAdjustment(slot.date, hardDates, snapshot);
      const quality = reason ? null : qualityWorkout(slot, distanceM, weekDistanceM, kind, pace);
      if (quality) {
        workouts[index] = quality;
        hardDates.push(slot.date);
        delivered += 1;
        rejected = undefined;
        break;
      }
      rejected ??= { index, reason: reason ?? 'LIMITED_VOLUME_OR_TIME' };
    }
    if (rejected) workouts[rejected.index]?.adjustments.push(rejected.reason);
  }
  if (phase === 'base' && !week.periods.some((period) => period.phase === 'taper')) {
    const index = workouts.findIndex(
      ({ purpose, adjustments }) => purpose === 'aerobic_endurance' && adjustments.length === 0,
    );
    const run = runs[index];
    const strides = run && qualityWorkout(run.slot, run.distanceM, weekDistanceM, 'R', pace);
    if (strides) workouts[index] = strides;
  }
  const heavyLong = workouts.some(({ purpose, hard }) => purpose === 'long_endurance' && hard);
  return delivered > 0 && delivered + Number(heavyLong) >= kinds.length;
}

/** T14 (spec §1.1, §2–4, §10). Race, dữ liệu nguồn và giờ đồng hồ do phía gọi cung cấp. */
export function generateStandardPlan(
  snapshot: PlanPreparationSnapshot,
): Result<StandardPlan, StandardPlanError> {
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
    const vdot = vdotFromPerformance(benchmark);
    if (!vdot.ok && !parQPositive) return err({ code: vdot.error });
    if (vdot.ok) {
      const paces = trainingPaces(vdot.value.vdot);
      if (!paces.ok) return err({ code: paces.error });
      pace = { benchmark, paces: paces.value };
    }
  }
  if (pace && !hr && !parQPositive) return err({ code: 'MISSING_HR_REFERENCE' });
  const testDistanceM =
    parQPositive || pace ? 0 : avgWeeklyKm < rules.benchmarkShortBelowKm ? 3000 : 5000;
  const taper = taperStages(race.date, distance.taperDays);
  const scheduled = scheduleWeeks(
    snapshot,
    taper,
    pace,
    hr,
    baselineM,
    distance.longMaxMinutes,
    testDistanceM,
  );
  if (!scheduled.ok) return scheduled;
  const { weeks, referenceWeekM } = scheduled.value;
  if (weeks.every(({ workouts }) => workouts.length === 0))
    return err({ code: 'NO_TRAINING_VOLUME' });
  const qualityWeeks = weeks.filter(({ qualityWeek }) => qualityWeek).length;
  let goal: GoalBreakdown | null = null;
  if (pace && !parQPositive) {
    const computed = computeGoal(
      {
        benchmark: pace.benchmark,
        race,
        mode: 'standard',
        training4w: { avgWeeklyKm, longestRunKm: snapshot.longestRunKm },
      },
      today,
      qualityWeeks,
    );
    if (!computed.ok) return err({ code: computed.error });
    goal = computed.value;
  }

  return ok({
    engineVersion: ENGINE_VERSION,
    status: parQPositive ? 'easy_only' : pace ? 'standard' : 'benchmark_pending',
    advisory: parQPositive ? 'CONSULT_DOCTOR' : pace ? null : 'REGENERATE_AFTER_TEST',
    avgWeeklyKm,
    benchmarkFlags,
    qualityWeeks,
    goal,
    weeks: traceWeeks(weeks, snapshot, pace, hr),
    taper: { startDate: taper[0]!.startDate, referenceWeekM, stages: taper },
    race: { date: race.date, distanceM: race.distanceM, notes: ['STOP_HEAVY_LEG_GYM'] },
  });
}

function scheduleWeeks(
  snapshot: PlanPreparationSnapshot,
  taper: readonly TrainingPeriod[],
  pace: PaceContext | null,
  hr: HrZones | null,
  baselineM: number,
  longMaxMinutes: number | null,
  testDistanceM: number,
): Result<{ weeks: WeekDraft[]; referenceWeekM: number }, StandardPlanError> {
  const weeks: WeekDraft[] = [];
  const history: [number, number, number] = [baselineM, baselineM, baselineM];
  const recentNormalM: number[] = [];
  let referenceWeekM = baselineM;
  let lastNormalM = baselineM;
  let lastHard: LocalDate | null = null;
  for (const week of planCalendar(snapshot, taper, snapshot.parQPositive)) {
    const { slots, ...schedule } = week;
    const index = weeks.length;
    const previous = weeks.at(-1);
    const previousHard = lastHard ? [lastHard, snapshot.race.date] : [snapshot.race.date];
    const fullWeekTargetM = Math.min(
      nextNormalTarget(
        previous?.fullWeekTargetM ?? baselineM,
        lastNormalM,
        index,
        previous?.recovery ?? false,
        week.recovery,
        snapshot.parQPositive,
      ),
      volumeCeiling(history),
    );
    const taperWeek = week.periods.some(({ phase }) => phase === 'taper');
    if (taperWeek && !weeks.at(-1)?.periods.some(({ phase }) => phase === 'taper')) {
      referenceWeekM = recentNormalM.length
        ? recentNormalM.reduce((sum, meters) => sum + meters, 0) / recentNormalM.length
        : baselineM;
    }
    const hasTest = index === 0 && testDistanceM > 0;
    if (hasTest && (!slots[0] || placementAdjustment(slots[0].date, previousHard, snapshot))) {
      return err({ code: 'BENCHMARK_TEST_UNSCHEDULABLE', date: slots[0]?.date ?? week.startDate });
    }
    const runs = [];
    for (const period of week.periods) {
      const periodSlots = runSlots(
        week,
        period,
        snapshot,
        pace,
        longMaxMinutes,
        previousHard,
        Boolean(pace) && !week.recovery && !snapshot.parQPositive,
      );
      const taperPeriod = period.phase === 'taper';
      const periodBaseM = taperPeriod ? referenceWeekM * period.volumeFraction : fullWeekTargetM;
      const budget = Math.floor((periodBaseM * periodSlots.length) / snapshot.availability.length);
      const testM = hasTest ? testDistanceM : 0;
      if (testM > 0 && budget <= testM) {
        return err({ code: 'BENCHMARK_TEST_UNSCHEDULABLE', date: week.startDate });
      }
      const allocated = allocate(periodSlots, budget, testM);
      if (taperPeriod && allocated.reduce((sum, run) => sum + run.distanceM, 0) < budget) {
        return err({ code: 'TAPER_VOLUME_UNSCHEDULABLE', date: period.startDate });
      }
      runs.push(...allocated.filter(({ distanceM }) => distanceM > 0));
    }
    const distanceM = runs.reduce((sum, run) => sum + run.distanceM, 0);
    const fullWeekDistanceM = slots.length
      ? (distanceM * snapshot.availability.length) / slots.length
      : fullWeekTargetM;
    if (taperWeek && fullWeekDistanceM > volumeCeiling(history)) {
      return err({ code: 'TAPER_VOLUME_UNSCHEDULABLE', date: week.startDate });
    }
    const workouts = runs.map(({ slot, distanceM }) =>
      easyWorkout(slot, distanceM, pace, hr, week.recovery, snapshot.parQPositive),
    );
    if (hasTest) {
      const first = runs[0]!;
      const weeklyTimeS = workouts.reduce((sum, session) => sum + session.durationS, 0);
      workouts[0] = benchmarkWorkout(first.slot, first.distanceM, testDistanceM, weeklyTimeS, hr);
    }
    const delivered =
      pace && !snapshot.parQPositive
        ? assignQuality(runs, workouts, week, distanceM, pace, snapshot, previousHard)
        : false;
    lastHard = workouts.findLast(({ hard }) => hard)?.date ?? lastHard;
    weeks.push({
      ...schedule,
      fullWeekTargetM,
      fullWeekDistanceM,
      distanceM,
      qualityWeek: delivered && !taperWeek,
      gym: gymSchedule(week, snapshot),
      workouts,
    });
    if (!week.recovery && !taperWeek && slots.length > 0) {
      lastNormalM = Math.floor(fullWeekDistanceM);
      recentNormalM.push(fullWeekDistanceM);
      if (recentNormalM.length > 2) recentNormalM.shift();
    }
    history.push(fullWeekDistanceM);
    history.shift();
  }
  return ok({ weeks, referenceWeekM });
}

function traceWeeks(
  weeks: readonly WeekDraft[],
  snapshot: PlanPreparationSnapshot,
  pace: PaceContext | null,
  hr: HrZones | null,
): StandardPlanWeek[] {
  const heavyDates = weeks.flatMap(({ workouts }) =>
    workouts.filter(({ hard }) => hard).map(({ date }) => date),
  );
  let hardIndex = 0;
  return weeks.map(({ workouts, ...week }) => ({
    ...week,
    workouts: workouts.map((workout) => {
      const previous = heavyDates[hardIndex - 1] ?? null;
      if (workout.hard) hardIndex += 1;
      const next = heavyDates[hardIndex] ?? snapshot.race.date;
      return traceWorkout(workout, week.distanceM, pace, hr, snapshot, previous, next);
    }),
  }));
}
