import {
  err,
  GOAL_INPUT_LIMITS,
  ok,
  type LocalDate,
  type PlanPreparationSnapshot,
  type Result,
} from '@run-planner/contracts';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { addDays, daysBetween } from '../local-date';
import type { HrZones } from '../zones/hr-zones';
import {
  nextNormalTarget,
  stepTarget,
  volumeCeiling,
  type CalendarWeek,
  type ScheduleRules,
  type TrainingPeriod,
  type TrainingPhase,
} from './plan-calendar';
import { weekdayIndex } from './standard-plan';
import {
  benchmarkTimeBudgetS,
  benchmarkWorkout,
  easyWorkout,
  placementAdjustment,
  qualityWorkout,
  traceWorkout,
  unpacedMinutes,
  type PaceContext,
  type RunSlot,
  type StandardWorkout,
  type WorkoutDraft,
} from './workouts';

/** Cự ly dài nhất được coi là đua ngắn (5K, 10K) ở spec §4.1. */
const SHORT_RACE_MAX_M = 10_000;

type QualityKind = 'T' | 'I';

/** Vùng T/I có trong các bài của một tuần. */
function qualityKinds(workouts: readonly WorkoutDraft[]): Set<QualityKind> {
  const kinds = new Set<QualityKind>();
  for (const { segments } of workouts)
    for (const { zone } of segments) if (zone === 'T' || zone === 'I') kinds.add(zone);
  return kinds;
}

interface ScheduleLayout {
  readonly weeks: Iterable<CalendarWeek>;
  readonly taper: readonly TrainingPeriod[];
  readonly crazy?: {
    readonly earliestTest: LocalDate;
    readonly latestTest: LocalDate;
    readonly completedTest?: LocalDate;
  };
}

interface ScheduleWeeksParams {
  readonly snapshot: PlanPreparationSnapshot;
  readonly layout: ScheduleLayout;
  readonly rules: ScheduleRules;
  readonly pace: PaceContext | null;
  readonly hr: HrZones | null;
  readonly baselineM: number;
  readonly longMaxMinutes: number | null;
  readonly testDistanceM: 0 | 3000 | 5000;
  /** Tuần (đếm từ 0) xếp buổi test của plan thường. Chế độ Cơ bản dùng tuần 2 (spec §1.3). */
  readonly testWeekIndex?: number;
}

export interface ScheduleError {
  readonly code: 'BENCHMARK_TEST_UNSCHEDULABLE' | 'TAPER_VOLUME_UNSCHEDULABLE';
  readonly date: LocalDate;
}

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

export interface WeekDraft extends ScheduledWeek {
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

export function gymSchedule(
  week: CalendarWeek,
  snapshot: PlanPreparationSnapshot,
  rules: ScheduleRules,
): ScheduledWeek['gym'] {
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
  rules: ScheduleRules,
): RunSlot[] {
  const slots = available.filter(({ date }) => date >= period.startDate && date <= period.endDate);
  // 5K/10K: chạy dài tối đa 90 phút để không thành bài nặng, chừa chỗ cho T và I (spec §4.1, T76).
  const heavyLongAllowed = allowHeavyLong && snapshot.race.distanceM > SHORT_RACE_MAX_M;
  return slots.map(({ date, maxMinutes }): RunSlot => {
    const preferredLong = weekdayIndex(date) + 1 === snapshot.longRunWeekday;
    const long = preferredLong && (slots.length > 1 || period.phase === 'taper');
    const placement =
      long && heavyLongAllowed ? placementAdjustment(date, previousHard, snapshot) : null;
    const heavyLong = long && heavyLongAllowed && !placement;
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

/** Giới hạn khi chia km một tuần (spec §4.1, T76). */
interface AllocationLimits {
  /** Trần mỗi buổi: 110% buổi dài nhất đã có (Frandsen 2025). */
  readonly sessionCapM: number;
  /** Trần buổi E khi chạy dài của tuần nằm ở phần taper (tuần có cả phần thường và taper). */
  readonly easyCapM: number;
  /** Chạy dài tuần thường không ngắn hơn buổi dài nhất 4 tuần trước plan. */
  readonly longFloorM: number;
}

const NO_LIMITS: AllocationLimits = { sessionCapM: Infinity, easyCapM: Infinity, longFloorM: 0 };

function allocate(
  slots: readonly RunSlot[],
  budgetM: number,
  test: { date: LocalDate; distanceM: number } | null,
  rules: ScheduleRules,
  limits: AllocationLimits = NO_LIMITS,
): RunAllocation[] {
  const runs = slots.map((slot) => ({ slot, distanceM: 0 }));
  const testRun = test ? runs.find((run) => run.slot.date === test.date) : undefined;
  if (test && testRun) testRun.distanceM = test.distanceM;
  let remaining = budgetM - (testRun?.distanceM ?? 0);
  const long = runs.find((run) => run.slot.long && run !== testRun);
  const easy = runs.filter((run) => run !== long && run !== testRun);
  const capOf = (run: RunAllocation) => Math.min(run.slot.capacityM, limits.sessionCapM);
  if (remaining <= 0) return runs;
  if (slots.some(({ capacityM }) => capacityM === Infinity)) {
    // Chưa có pace: chia km theo trần phút của từng buổi, nên chạy dài (90 phút) nhận nhiều hơn
    // buổi E (tối đa 60 phút). Buổi E không dài hơn chạy dài (spec §4.1 "Buổi E chưa có pace").
    const easyMinutes = Math.min(rules.unpacedEasyMaxMinutes, long?.slot.maxMinutes ?? Infinity);
    const weight = (run: RunAllocation) =>
      run === long ? run.slot.maxMinutes : Math.min(run.slot.maxMinutes, easyMinutes);
    const total = [...easy, ...(long ? [long] : [])].reduce((sum, run) => sum + weight(run), 0);
    const budget = remaining;
    for (const run of easy) {
      run.distanceM = Math.min(Math.floor((budget * weight(run)) / total), capOf(run));
    }
    if (long) {
      const easyM = easy.reduce((sum, run) => sum + run.distanceM, 0);
      long.distanceM = Math.min(budget - easyM, capOf(long));
    }
    for (const run of easy) {
      run.distanceM = Math.min(run.distanceM, long?.distanceM ?? Infinity, limits.easyCapM);
    }
    // Trả phần mét lẻ do làm tròn xuống, vẫn giữ các trần (bậc taper 40% cần đủ mục tiêu).
    let leftover = budget - [...easy, ...(long ? [long] : [])].reduce((s, r) => s + r.distanceM, 0);
    for (const run of easy) {
      const room = Math.min(capOf(run), long?.distanceM ?? Infinity, limits.easyCapM);
      const meters = Math.max(0, Math.min(leftover, room - run.distanceM, 1));
      run.distanceM += meters;
      leftover -= meters;
    }
    return runs;
  }
  // Chạy dài lấy ít nhất 30% km tuần, phần chia đều và buổi dài nhất trước plan, để luôn là buổi
  // dài nhất của tuần (spec §4.1, T75, T76).
  const fairShareM = Math.ceil(remaining / Math.max(1, easy.length + (long ? 1 : 0)));
  if (long) {
    long.distanceM = Math.min(
      remaining,
      capOf(long),
      Math.max(
        Math.floor((budgetM * rules.longPercent) / 100),
        fairShareM,
        Math.min(limits.longFloorM, Math.floor((budgetM * rules.longFloorMaxPercent) / 100)),
      ),
    );
    remaining -= long.distanceM;
  }
  const easyCap = (run: RunAllocation) =>
    Math.min(capOf(run), long?.distanceM ?? Infinity, limits.easyCapM);
  let active = easy.filter((run) => easyCap(run) > 0);
  while (remaining > 0 && active.length > 0) {
    const share = Math.ceil(remaining / active.length);
    for (const run of active) {
      const meters = Math.max(0, Math.min(remaining, share, easyCap(run) - run.distanceM));
      run.distanceM += meters;
      remaining -= meters;
    }
    active = active.filter((run) => run.distanceM < easyCap(run));
  }
  if (long && remaining > 0) {
    const otherM = budgetM - remaining - long.distanceM;
    const longLimit =
      long.slot.phase === 'taper'
        ? capOf(long)
        : Math.max(
            long.distanceM,
            Math.floor((otherM * rules.longPercent) / (100 - rules.longPercent)),
          );
    long.distanceM = Math.min(longLimit, capOf(long), long.distanceM + remaining);
  }
  return runs;
}

function unpacedEasyLimit(
  runs: readonly RunAllocation[],
  rules: ScheduleRules,
  testDate?: LocalDate,
): number {
  const long = runs.find(({ slot }) => slot.long && slot.date !== testDate);
  return Math.min(rules.unpacedEasyMaxMinutes, long?.slot.maxMinutes ?? Infinity);
}

function scheduleBenchmark(
  slots: readonly RunSlot[],
  budgetM: number,
  distanceM: 3000 | 5000,
  snapshot: PlanPreparationSnapshot,
  previousHard: readonly LocalDate[],
  rules: ScheduleRules,
  limits: AllocationLimits,
  window?: { eligible: (date: LocalDate) => boolean; taperRuns: readonly RunAllocation[] },
): ScheduledBenchmark | null {
  if (budgetM <= distanceM) return null;
  for (const slot of slots) {
    const { date } = slot;
    if (window && !window.eligible(date)) continue;
    if (placementAdjustment(date, previousHard, snapshot)) continue;
    const runs = allocate(slots, budgetM, { date, distanceM }, rules, limits).filter(
      (run) => run.distanceM > 0,
    );
    const recoveryDate = window && addDays(date, 1);
    if (
      recoveryDate &&
      slots.some((candidate) => candidate.date === recoveryDate) &&
      !runs.some((run) => run.slot.date === recoveryDate)
    )
      continue;
    const weeklyRuns = window ? [...runs, ...window.taperRuns] : runs;
    const easyLimit = unpacedEasyLimit(weeklyRuns, rules, date);
    const weeklyS = weeklyRuns.reduce(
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
  rules: ScheduleRules,
  crazy?: { preTaperInterval: boolean },
  standard?: { preferInterval: boolean; taperKinds: ReadonlySet<QualityKind> },
): boolean {
  if (week.recovery) return false;
  const phase = week.periods[0]?.phase;
  const shortWeek = phase === 'base' || week.partial || workouts.length <= 3;
  const raceZone = snapshot.race.distanceM === MARATHON_M ? 'M' : 'HM';
  const mixed =
    Boolean(crazy) && phase !== 'taper' && week.periods.some((period) => period.phase === 'taper');
  const raceSpecificWeek =
    (phase === 'peak' || phase === 'taper' || mixed) && snapshot.race.distanceM >= HALF_MARATHON_M;
  const racePacePlaced =
    raceSpecificWeek &&
    assignRacePaceLong(
      runs,
      workouts,
      weekDistanceM,
      raceZone,
      pace,
      snapshot,
      previousHard,
      rules,
    );
  const racePaceTuneup = crazy && phase === 'taper' && raceSpecificWeek && !racePacePlaced;
  const kinds = mixed
    ? crazy?.preTaperInterval
      ? (['I', 'T'] as const)
      : (['T'] as const)
    : racePaceTuneup
      ? ([raceZone, 'T'] as const)
      : standardKinds(phase, shortWeek, raceSpecificWeek, snapshot, standard);
  const hardDates = [
    ...previousHard,
    ...workouts.filter(({ hard }) => hard).map(({ date }) => date),
  ];
  let delivered = 0;
  for (const kind of kinds) {
    if (hardDates.length - previousHard.length >= rules.scheduledHardPerWeek) break;
    if ((mixed || racePaceTuneup) && delivered > 0) break;
    let rejected: { index: number; reason: WorkoutDraft['adjustments'][number] } | undefined;
    for (const [index, { slot, distanceM }] of runs.entries()) {
      const current = workouts[index]!;
      if (
        (mixed && slot.phase === 'taper') ||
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
  if (crazy || (phase === 'base' && !week.periods.some((period) => period.phase === 'taper'))) {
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

/**
 * Bài chất lượng của plan thường (spec §4.1, T76). 5K/10K ở Xây dựng và Cao điểm: tuần ít buổi
 * xen kẽ T và I. Taper chỉ dùng vùng đã có ở hai tuần thường trước đó (Bosquet 2007).
 */
function standardKinds(
  phase: TrainingPhase | undefined,
  shortWeek: boolean,
  raceSpecificWeek: boolean,
  snapshot: PlanPreparationSnapshot,
  standard: { preferInterval: boolean; taperKinds: ReadonlySet<QualityKind> } | undefined,
): readonly QualityKind[] {
  const shortRace = snapshot.race.distanceM <= SHORT_RACE_MAX_M;
  const kinds: readonly QualityKind[] =
    shortWeek || raceSpecificWeek
      ? shortRace && standard?.preferInterval && (phase === 'build' || phase === 'peak')
        ? ['I']
        : ['T']
      : ['T', 'I'];
  if (phase !== 'taper' || !standard) return kinds;
  const kept = kinds.filter((kind) => standard.taperKinds.has(kind));
  if (kept.length) return kept;
  return (['T', 'I'] as const).filter((kind) => standard.taperKinds.has(kind)).slice(0, 1);
}

function assignRacePaceLong(
  runs: readonly RunAllocation[],
  workouts: WorkoutDraft[],
  weekDistanceM: number,
  zone: 'M' | 'HM',
  pace: PaceContext,
  snapshot: PlanPreparationSnapshot,
  previousHard: readonly LocalDate[],
  rules: ScheduleRules,
): boolean {
  const index = runs.findIndex(({ slot }) => slot.long);
  const run = runs[index];
  if (!run) return false;
  const otherHard = workouts.filter((workout, i) => i !== index && workout.hard);
  if (otherHard.length >= rules.scheduledHardPerWeek) return false;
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

function allocateTaper(
  taper: readonly TrainingPeriod[],
  snapshot: PlanPreparationSnapshot,
  referenceWeekM: number,
  pace: PaceContext | null,
  longMaxMinutes: number | null,
  previousHard: readonly LocalDate[],
  rules: ScheduleRules,
  sessionCapM: number,
): Result<RunAllocation[], ScheduleError> {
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
      rules,
    );
    const stageBaselineM = (referenceWeekM * slots.length) / snapshot.availability.length;
    const stageTargetM = stageBaselineM * stage.volumeFraction;
    // Giữ ít nhất 40% khối lượng khi làm tròn ở bậc sát cận dưới.
    const targetM =
      stage.volumeFraction * 100 === rules.taperMinVolumePercent
        ? Math.ceil(stageTargetM)
        : Math.floor(stageTargetM);
    const stageRuns = allocate(slots, targetM, null, rules, { ...NO_LIMITS, sessionCapM });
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

export function scheduleWeeks({
  snapshot,
  layout: { weeks: layout, taper, crazy },
  rules,
  pace,
  hr,
  baselineM,
  longMaxMinutes,
  testDistanceM,
  testWeekIndex = 0,
}: ScheduleWeeksParams): Result<{ weeks: WeekDraft[]; referenceWeekM: number }, ScheduleError> {
  const weeks: WeekDraft[] = [];
  const history: [number, number, number] = [baselineM, baselineM, baselineM];
  const recentNormalM: number[] = [];
  let referenceWeekM = baselineM;
  let taperRuns: readonly RunAllocation[] = [];
  let lastNormalM = baselineM;
  const completedTest = crazy?.completedTest;
  let lastHard = completedTest ?? null;
  let testDate = completedTest;
  // T76: plan thường tăng km theo bậc; 5K/10K có trần đỉnh so với mức nền.
  let blockTargetM = baselineM;
  const peakCeilingM =
    snapshot.race.distanceM <= SHORT_RACE_MAX_M
      ? Math.floor((baselineM * rules.shortRacePeakPercent) / 100)
      : Infinity;
  // T76: trần mỗi buổi theo buổi dài nhất đã có, kể cả các buổi đã xếp trong plan (Frandsen 2025).
  const runsPerWeek = Math.max(1, snapshot.availability.length);
  const longestBeforeM = snapshot.longestRunKm * 1000;
  let longestM = Math.max(longestBeforeM, baselineM / runsPerWeek);
  const recentKinds: Set<QualityKind>[] = [];
  let lastKinds = new Set<QualityKind>();
  const canTest =
    crazy &&
    ((date: LocalDate) =>
      date >= crazy.earliestTest &&
      date <= crazy.latestTest &&
      snapshot.availability.some(({ weekday }) => weekday === weekdayIndex(addDays(date, 1)) + 1));
  for (const week of layout) {
    const { slots, ...schedule } = week;
    const index = weeks.length;
    const previous = weeks.at(-1);
    const previousHard = lastHard ? [lastHard, snapshot.race.date] : [snapshot.race.date];
    const normalTarget = crazy
      ? nextNormalTarget(
          previous?.fullWeekTargetM ?? baselineM,
          lastNormalM,
          index,
          previous?.recovery ?? false,
          week.recovery,
          snapshot.parQPositive,
          rules,
        )
      : stepTarget(
          blockTargetM,
          lastNormalM,
          index,
          week.recovery,
          snapshot.parQPositive,
          runsPerWeek,
          peakCeilingM,
          rules,
        );
    if (!crazy && !week.recovery) blockTargetM = normalTarget;
    const sessionCapM = Math.floor((longestM * rules.sessionGrowthPercent) / 100);
    const fullWeekTargetM = Math.min(
      normalTarget,
      volumeCeiling(history, rules),
      GOAL_INPUT_LIMITS.avgWeeklyKm.max * 1000,
    );
    const taperWeek = week.periods.some(({ phase }) => phase === 'taper');
    const pendingCrazyTest = crazy && testDistanceM !== 0 && !testDate;
    if (taperWeek && !weeks.at(-1)?.periods.some(({ phase }) => phase === 'taper')) {
      // Nếu còn chờ xếp test Crazy, test chỉ có thể rơi vào phần trước taper của tuần này.
      // Khi đó mọi tuần đã qua đều nằm trước ngày hồi phục.
      const referenceWeeks = pendingCrazyTest ? [] : recentNormalM;
      referenceWeekM = referenceWeeks.length
        ? referenceWeeks.reduce((sum, meters) => sum + meters, 0) / referenceWeeks.length
        : baselineM;
      const allocated = allocateTaper(
        taper,
        snapshot,
        referenceWeekM,
        pace,
        longMaxMinutes,
        previousHard,
        rules,
        sessionCapM,
      );
      if (!allocated.ok) {
        // Spec §4.2: xếp test mà taper không còn khả thi thì coi như "không đủ chỗ cho test".
        // Bộ sinh Crazy bắt mã này để dùng lại mốc hoặc chỉ xếp E; nếu taper vẫn bất khả thi
        // khi không có test, lần sinh lại đó trả `TAPER_VOLUME_UNSCHEDULABLE` thật.
        return pendingCrazyTest
          ? err({ code: 'BENCHMARK_TEST_UNSCHEDULABLE', date: crazy.earliestTest })
          : allocated;
      }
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
    const hasTest = testDistanceM !== 0 && (crazy ? !testDate : index === testWeekIndex);
    const weekLongTaperM = Math.max(
      0,
      ...weekTaperRuns.filter(({ slot }) => slot.long).map(({ distanceM }) => distanceM),
    );
    const limitsFor = (periodSlots: readonly RunSlot[]): AllocationLimits => ({
      sessionCapM,
      easyCapM:
        weekLongTaperM > 0 && !periodSlots.some(({ long }) => long) ? weekLongTaperM : Infinity,
      longFloorM: week.recovery ? 0 : longestBeforeM,
    });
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
        completedTest ? slots.filter(({ date }) => date > completedTest) : slots,
        period,
        snapshot,
        pace,
        longMaxMinutes,
        previousHard,
        // Tuần test của plan thường: chạy dài không được thành bài nặng (test là bài nặng duy nhất).
        Boolean(pace) && !week.recovery && !snapshot.parQPositive && !(hasTest && !crazy),
        rules,
      );
      const budget = Math.min(
        Math.floor((fullWeekTargetM * periodSlots.length) / snapshot.availability.length),
        normalBudgetM,
      );
      if (hasTest) {
        test = scheduleBenchmark(
          periodSlots,
          budget,
          testDistanceM,
          snapshot,
          previousHard,
          rules,
          limitsFor(periodSlots),
          canTest ? { eligible: canTest, taperRuns: weekTaperRuns } : undefined,
        );
        if (test && crazy) {
          testDate = test.date;
          // Tuần đã xếp trước test vẫn tính vào V04, nhưng không làm mốc sau hồi phục.
          recentNormalM.length = 0;
          lastNormalM = baselineM;
        }
        if (!test && !crazy) {
          return err({
            code: 'BENCHMARK_TEST_UNSCHEDULABLE',
            date: slots[0]?.date ?? week.startDate,
          });
        }
      }
      const allocated =
        test?.runs ?? allocate(periodSlots, budget, null, rules, limitsFor(periodSlots));
      runs.push(...allocated.filter(({ distanceM }) => distanceM > 0));
    }
    if (taperWeek && pendingCrazyTest && !testDate) {
      return err({ code: 'BENCHMARK_TEST_UNSCHEDULABLE', date: crazy.earliestTest });
    }
    const distanceM = runs.reduce((sum, run) => sum + run.distanceM, 0);
    const fullWeekDistanceM = slots.length
      ? (distanceM * snapshot.availability.length) / slots.length
      : fullWeekTargetM;
    if (taperWeek && fullWeekDistanceM > volumeCeiling(history, rules)) {
      return err({ code: 'TAPER_VOLUME_UNSCHEDULABLE', date: week.startDate });
    }
    const easyMaxMinutes = unpacedEasyLimit(runs, rules, test?.date);
    const recoveryDate = testDate ? addDays(testDate, 1) : null;
    const workouts = runs.map(({ slot, distanceM }) =>
      test && slot.date === test.date
        ? benchmarkWorkout(slot, distanceM, test.distanceM, test.timeS, hr)
        : easyWorkout(
            slot,
            distanceM,
            // Tuần test của plan thường chạy nhẹ theo thời gian, như khi chưa có mốc.
            test && !crazy ? null : pace,
            hr,
            week.recovery || slot.date === recoveryDate,
            snapshot.parQPositive,
            easyMaxMinutes,
          ),
    );
    // Tuần có test (plan thường): buổi test là bài nặng duy nhất của tuần, giữ V05.
    const delivered =
      pace && !snapshot.parQPositive && !(test && !crazy)
        ? assignQuality(
            runs,
            workouts,
            week,
            distanceM,
            pace,
            snapshot,
            [
              ...previousHard,
              ...taperRuns
                .filter(
                  ({ slot, distanceM }) =>
                    slot.date > week.endDate &&
                    slot.long &&
                    distanceM * pace.paces.easy.slowS > rules.heavyLongMinutes * 60_000,
                )
                .map(({ slot }) => slot.date),
            ],
            rules,
            crazy ? { preTaperInterval: previous?.qualityWeek === true } : undefined,
            crazy
              ? undefined
              : {
                  preferInterval: lastKinds.has('T') && !lastKinds.has('I'),
                  taperKinds: new Set(recentKinds.flatMap((kinds) => [...kinds])),
                },
          )
        : false;
    const kinds = qualityKinds(workouts);
    if (kinds.size > 0 && !taperWeek) lastKinds = kinds;
    longestM = Math.max(longestM, ...workouts.map(({ distanceM }) => distanceM));
    lastHard = workouts.findLast(({ hard }) => hard)?.date ?? lastHard;
    weeks.push({
      ...schedule,
      fullWeekTargetM,
      fullWeekDistanceM,
      distanceM,
      qualityWeek: delivered && !taperWeek,
      gym: gymSchedule(week, snapshot, rules),
      workouts,
    });
    const normalWeek = !week.recovery && !taperWeek && slots.length > 0;
    if (
      normalWeek &&
      (!crazy || (distanceM > 0 && (!recoveryDate || week.endDate > recoveryDate)))
    ) {
      lastNormalM = Math.floor(fullWeekDistanceM);
      recentNormalM.push(fullWeekDistanceM);
      if (recentNormalM.length > 2) recentNormalM.shift();
      recentKinds.push(kinds);
      if (recentKinds.length > 2) recentKinds.shift();
    }
    history.push(fullWeekDistanceM);
    history.shift();
  }
  if (
    crazy &&
    testDistanceM !== 0 &&
    (!testDate ||
      !weeks.some(({ workouts }) =>
        workouts.some(
          ({ date, purpose }) => date === addDays(testDate, 1) && purpose === 'recovery',
        ),
      ))
  ) {
    return err({ code: 'BENCHMARK_TEST_UNSCHEDULABLE', date: crazy.earliestTest });
  }
  return ok({ weeks, referenceWeekM });
}

export function traceWeeks(
  weeks: readonly WeekDraft[],
  snapshot: PlanPreparationSnapshot,
  pace: PaceContext | null,
  hr: HrZones | null,
  completedTest?: LocalDate,
): StandardPlanWeek[] {
  const heavyDates = weeks.flatMap(({ workouts }) =>
    workouts.filter(({ hard }) => hard).map(({ date }) => date),
  );
  let hardIndex = 0;
  return weeks.map(({ workouts, ...week }) => ({
    ...week,
    trace: { rules: ['V04'] },
    workouts: workouts.map((workout) => {
      const previous = heavyDates[hardIndex - 1] ?? completedTest ?? null;
      if (workout.hard) hardIndex += 1;
      const next = heavyDates[hardIndex] ?? snapshot.race.date;
      return traceWorkout(workout, week.distanceM, pace, hr, snapshot, previous, next);
    }),
  }));
}
