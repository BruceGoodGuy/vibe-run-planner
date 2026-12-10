import {
  err,
  GOAL_INPUT_LIMITS,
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
  benchmarkTimeBudgetS,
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
  readonly trace: { readonly rules: readonly ['V04'] };
}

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
  | {
      readonly code: 'BENCHMARK_TEST_UNSCHEDULABLE' | 'TAPER_VOLUME_UNSCHEDULABLE';
      readonly date: LocalDate;
    };

interface WeekDraft extends ScheduledWeek {
  readonly workouts: readonly WorkoutDraft[];
}

interface RunAllocation {
  readonly slot: RunSlot;
  distanceM: number;
}

interface ScheduledBenchmark {
  readonly date: LocalDate;
  readonly distanceM: 3000 | 5000;
  readonly timeS: number;
  readonly runs: RunAllocation[];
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
  available: CalendarWeek['slots'],
  period: TrainingPeriod,
  snapshot: PlanPreparationSnapshot,
  pace: PaceContext | null,
  longMaxMinutes: number | null,
  previousHard: readonly LocalDate[],
  allowHeavyLong: boolean,
): RunSlot[] {
  const slots = available.filter(({ date }) => date >= period.startDate && date <= period.endDate);
  return slots.map(({ date, maxMinutes }): RunSlot => {
    const preferredLong = weekdayIndex(date) + 1 === snapshot.longRunWeekday;
    const long = preferredLong && (slots.length > 1 || period.phase === 'taper');
    const placement =
      long && allowHeavyLong ? placementAdjustment(date, previousHard, snapshot) : null;
    const heavyLong = long && allowHeavyLong && !placement;
    const longCap = heavyLong ? (longMaxMinutes ?? maxMinutes) : rules.heavyLongMinutes;
    const minutes = preferredLong
      ? Math.min(maxMinutes, longCap, longMaxMinutes ?? maxMinutes)
      : maxMinutes;
    return {
      date,
      maxMinutes: pace ? minutes : Math.max(1, Math.floor(minutes * period.volumeFraction)),
      phase: period.phase,
      long,
      capacityM: pace ? Math.floor((minutes * 60_000) / pace.paces.easy.slowS) : Infinity,
      longAdjustment:
        preferredLong && !long
          ? 'LONG_RUN_VOLUME_LIMIT'
          : placement && minutes < maxMinutes
            ? placement
            : null,
    };
  });
}

function allocate(
  slots: readonly RunSlot[],
  budgetM: number,
  test: { date: LocalDate; distanceM: number } | null,
): RunAllocation[] {
  const runs = slots.map((slot) => ({ slot, distanceM: 0 }));
  const testRun = test ? runs.find((run) => run.slot.date === test.date) : undefined;
  if (test && testRun) testRun.distanceM = test.distanceM;
  let remaining = budgetM - (testRun?.distanceM ?? 0);
  const long = runs.find((run) => run.slot.long && run !== testRun);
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

function unpacedEasyLimit(runs: readonly RunAllocation[], testDate?: LocalDate): number {
  const long = runs.find(({ slot }) => slot.long && slot.date !== testDate);
  return Math.min(rules.unpacedEasyMaxMinutes, long?.slot.maxMinutes ?? Infinity);
}

function unpacedMinutes(slot: RunSlot, easyLimit: number, testDate?: LocalDate): number {
  return slot.long || slot.date === testDate
    ? slot.maxMinutes
    : Math.min(slot.maxMinutes, easyLimit);
}

function scheduleBenchmark(
  slots: readonly RunSlot[],
  budgetM: number,
  distanceM: 3000 | 5000,
  snapshot: PlanPreparationSnapshot,
  previousHard: readonly LocalDate[],
): ScheduledBenchmark | null {
  if (budgetM <= distanceM) return null;
  for (const slot of slots) {
    const { date } = slot;
    if (placementAdjustment(date, previousHard, snapshot)) continue;
    const runs = allocate(slots, budgetM, { date, distanceM }).filter((run) => run.distanceM > 0);
    const easyLimit = unpacedEasyLimit(runs, date);
    const weeklyS = runs.reduce(
      (sum, run) => sum + unpacedMinutes(run.slot, easyLimit, date) * 60,
      0,
    );
    const timeS = benchmarkTimeBudgetS(slot, distanceM, weeklyS);
    if (timeS !== null) return { date, distanceM, timeS, runs };
  }
  return null;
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
  const shortWeek = phase === 'base' || week.partial || workouts.length <= 3;
  const raceZone = snapshot.race.distanceM === MARATHON_M ? 'M' : 'HM';
  const raceSpecificWeek =
    (phase === 'peak' || phase === 'taper') && snapshot.race.distanceM >= HALF_MARATHON_M;
  const racePacePlaced =
    raceSpecificWeek &&
    assignRacePaceLong(runs, workouts, weekDistanceM, raceZone, pace, snapshot, previousHard);
  const kinds = shortWeek || raceSpecificWeek ? (['T'] as const) : (['T', 'I'] as const);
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
      if (
        slot.long ||
        slot.longAdjustment === 'LONG_RUN_VOLUME_LIMIT' ||
        current.purpose !== 'aerobic_endurance'
      )
        continue;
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
  if (raceSpecificWeek && !shortWeek) return delivered > 0 && racePacePlaced;
  return delivered > 0 && delivered + Number(heavyLong) >= kinds.length;
}

function assignRacePaceLong(
  runs: readonly RunAllocation[],
  workouts: WorkoutDraft[],
  weekDistanceM: number,
  zone: 'M' | 'HM',
  pace: PaceContext,
  snapshot: PlanPreparationSnapshot,
  previousHard: readonly LocalDate[],
): boolean {
  const index = runs.findIndex(({ slot }) => slot.long);
  const run = runs[index];
  if (!run) return false;
  const otherHard = workouts.filter((workout, i) => i !== index && workout.hard);
  if (otherHard.length >= 2) return false;
  const { slot, distanceM } = run;
  const hardDates = [...previousHard, ...otherHard.map(({ date }) => date)];
  const reason = placementAdjustment(slot.date, hardDates, snapshot);
  const quality = reason ? null : qualityWorkout(slot, distanceM, weekDistanceM, zone, pace);
  if (!quality) {
    const adjustments = workouts[index]!.adjustments;
    const adjustment = reason ?? 'LIMITED_VOLUME_OR_TIME';
    if (!adjustments.includes(adjustment)) adjustments.push(adjustment);
    return false;
  }
  workouts[index] = quality;
  return true;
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
  let goalUnavailableReason: StandardPlan['goalUnavailableReason'] = null;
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

function allocateTaper(
  taper: readonly TrainingPeriod[],
  snapshot: PlanPreparationSnapshot,
  referenceWeekM: number,
  pace: PaceContext | null,
  longMaxMinutes: number | null,
  previousHard: readonly LocalDate[],
): Result<RunAllocation[], StandardPlanError> {
  const runs: RunAllocation[] = [];
  let baselineM = 0;
  let totalM = 0;
  for (const stage of taper) {
    const available = [];
    const weekdays = new Map(snapshot.availability.map((slot) => [slot.weekday, slot.maxMinutes]));
    for (let offset = 0; offset <= daysBetween(stage.startDate, stage.endDate); offset += 1) {
      const date = addDays(stage.startDate, offset);
      const maxMinutes = weekdays.get(weekdayIndex(date) + 1);
      if (maxMinutes !== undefined) available.push({ date, maxMinutes });
    }
    const slots = runSlots(
      available,
      stage,
      snapshot,
      pace,
      longMaxMinutes,
      previousHard,
      pace !== null && !snapshot.parQPositive,
    );
    const stageBaselineM = (referenceWeekM * slots.length) / snapshot.availability.length;
    const stageTargetM = stageBaselineM * stage.volumeFraction;
    // Giữ ít nhất 40% khối lượng khi làm tròn ở bậc sát cận dưới.
    const targetM =
      stage.volumeFraction * 100 === rules.taperMinVolumePercent
        ? Math.ceil(stageTargetM)
        : Math.floor(stageTargetM);
    const stageRuns = allocate(slots, targetM, null);
    const stageDistanceM = stageRuns.reduce((sum, run) => sum + run.distanceM, 0);
    if (stageDistanceM < targetM) {
      return err({ code: 'TAPER_VOLUME_UNSCHEDULABLE', date: stage.startDate });
    }
    baselineM += stageBaselineM;
    totalM += stageDistanceM;
    runs.push(...stageRuns);
  }
  if (
    totalM === 0 ||
    totalM > (baselineM * rules.taperMaxVolumePercent) / 100 ||
    totalM < (baselineM * rules.taperMinVolumePercent) / 100
  ) {
    return err({ code: 'TAPER_VOLUME_UNSCHEDULABLE', date: taper[0]!.startDate });
  }
  return ok(runs.filter(({ distanceM }) => distanceM > 0));
}

function scheduleWeeks(
  snapshot: PlanPreparationSnapshot,
  taper: readonly TrainingPeriod[],
  pace: PaceContext | null,
  hr: HrZones | null,
  baselineM: number,
  longMaxMinutes: number | null,
  testDistanceM: 0 | 3000 | 5000,
): Result<{ weeks: WeekDraft[]; referenceWeekM: number }, StandardPlanError> {
  const weeks: WeekDraft[] = [];
  const history: [number, number, number] = [baselineM, baselineM, baselineM];
  const recentNormalM: number[] = [];
  let referenceWeekM = baselineM;
  let taperRuns: readonly RunAllocation[] = [];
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
      GOAL_INPUT_LIMITS.avgWeeklyKm.max * 1000,
    );
    const taperWeek = week.periods.some(({ phase }) => phase === 'taper');
    if (taperWeek && !weeks.at(-1)?.periods.some(({ phase }) => phase === 'taper')) {
      referenceWeekM = recentNormalM.length
        ? recentNormalM.reduce((sum, meters) => sum + meters, 0) / recentNormalM.length
        : baselineM;
      const allocated = allocateTaper(
        taper,
        snapshot,
        referenceWeekM,
        pace,
        longMaxMinutes,
        previousHard,
      );
      if (!allocated.ok) return allocated;
      taperRuns = allocated.value;
    }
    const weekTaperRuns = taperRuns.filter(
      ({ slot }) => slot.date >= week.startDate && slot.date <= week.endDate,
    );
    const taperM = weekTaperRuns.reduce((total, run) => total + run.distanceM, 0);
    const normalBudgetM = Math.max(
      0,
      Math.floor((fullWeekTargetM * slots.length) / snapshot.availability.length) - taperM,
    );
    const hasTest = index === 0 && testDistanceM !== 0;
    let test: ScheduledBenchmark | null = null;
    const runs: RunAllocation[] = [];
    for (const period of week.periods) {
      if (period.phase === 'taper') {
        runs.push(
          ...weekTaperRuns.filter(
            ({ slot }) => slot.date >= period.startDate && slot.date <= period.endDate,
          ),
        );
        continue;
      }
      const periodSlots = runSlots(
        slots,
        period,
        snapshot,
        pace,
        longMaxMinutes,
        previousHard,
        Boolean(pace) && !week.recovery && !snapshot.parQPositive,
      );
      const budget = Math.min(
        Math.floor((fullWeekTargetM * periodSlots.length) / snapshot.availability.length),
        normalBudgetM,
      );
      if (hasTest) {
        test = scheduleBenchmark(periodSlots, budget, testDistanceM, snapshot, previousHard);
        if (!test) {
          return err({
            code: 'BENCHMARK_TEST_UNSCHEDULABLE',
            date: slots[0]?.date ?? week.startDate,
          });
        }
      }
      const allocated = test?.runs ?? allocate(periodSlots, budget, null);
      runs.push(...allocated.filter(({ distanceM }) => distanceM > 0));
    }
    const distanceM = runs.reduce((sum, run) => sum + run.distanceM, 0);
    const fullWeekDistanceM = slots.length
      ? (distanceM * snapshot.availability.length) / slots.length
      : fullWeekTargetM;
    if (taperWeek && fullWeekDistanceM > volumeCeiling(history)) {
      return err({ code: 'TAPER_VOLUME_UNSCHEDULABLE', date: week.startDate });
    }
    const easyMaxMinutes = unpacedEasyLimit(runs, test?.date);
    const workouts = runs.map(({ slot, distanceM }) =>
      test && slot.date === test.date
        ? benchmarkWorkout(slot, distanceM, test.distanceM, test.timeS, hr)
        : easyWorkout(
            slot,
            distanceM,
            pace,
            hr,
            week.recovery,
            snapshot.parQPositive,
            unpacedMinutes(slot, easyMaxMinutes, test?.date),
          ),
    );
    const delivered =
      pace && !snapshot.parQPositive
        ? assignQuality(runs, workouts, week, distanceM, pace, snapshot, [
            ...previousHard,
            ...taperRuns
              .filter(
                ({ slot, distanceM }) =>
                  slot.date > week.endDate &&
                  slot.long &&
                  distanceM * pace.paces.easy.slowS > rules.heavyLongMinutes * 60_000,
              )
              .map(({ slot }) => slot.date),
          ])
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
    trace: { rules: ['V04'] },
    workouts: workouts.map((workout) => {
      const previous = heavyDates[hardIndex - 1] ?? null;
      if (workout.hard) hardIndex += 1;
      const next = heavyDates[hardIndex] ?? snapshot.race.date;
      return traceWorkout(workout, week.distanceM, pace, hr, snapshot, previous, next);
    }),
  }));
}
