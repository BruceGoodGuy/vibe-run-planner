import type { LocalDate, PlanPreparationSnapshot } from '@run-planner/contracts';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { addDays, daysBetween } from '../local-date';
import { trainingWeek, weekdayIndex, type TrainingWeek } from './standard-plan';

export type TrainingPhase = 'base' | 'build' | 'peak' | 'taper';

/** Quy tắc app, spec §4. */
export const STANDARD_PLAN_RULES = {
  distance: {
    5000: { minimumWeeks: 6, taperDays: 7, longMaxMinutes: 90 },
    10000: { minimumWeeks: 6, taperDays: 7, longMaxMinutes: 90 },
    [HALF_MARATHON_M]: { minimumWeeks: 8, taperDays: 10, longMaxMinutes: 150 },
    [MARATHON_M]: { minimumWeeks: 12, taperDays: 14, longMaxMinutes: 180 },
  },
  buildPercent: 40,
  peakPercent: 20,
  recoveryCycle: 4,
  recoveryPercent: 75,
  recoveryFreeWeeksBeforeTaper: 2,
  weeklyGrowthPercent: 110,
  twoWeekGrowthPercent: 130,
  longPercent: 30,
  legGymStopDays: 7,
  heavyGapDays: 2,
  heavyLongMinutes: 90,
  /** Spec §4: mặc định 2, tối đa 3 bài nặng mỗi tuần (V06). */
  maxHardPerWeek: 3,
  scheduledHardPerWeek: 2,
  unpacedEasyMaxMinutes: 60,
  easyTimePercent: 75,
  taperMinVolumePercent: 40,
  taperMaxVolumePercent: 59,
  thresholdPercent: 10,
  intervalPercent: 8,
  benchmarkShortBelowKm: 20,
  /** Spec §4.1 (T76): buổi không dài hơn buổi dài nhất đã có quá 10% (Frandsen 2025). */
  sessionGrowthPercent: 110,
  /** Spec §4.1 (T76): mỗi bậc tăng km tối đa 1,6 km cho mỗi buổi trong tuần (Daniels). */
  stepPerRunM: 1600,
  /** Spec §4.1 (T76): đỉnh km tuần của 5K/10K không quá 1,4 lần mức nền. */
  shortRacePeakPercent: 140,
  /** Spec §4.1 (T76): sàn chạy dài theo buổi dài nhất trước plan không vượt 40% km tuần. */
  longFloorMaxPercent: 40,
} as const;

export type ScheduleRules = Pick<
  typeof STANDARD_PLAN_RULES,
  | 'recoveryPercent'
  | 'weeklyGrowthPercent'
  | 'twoWeekGrowthPercent'
  | 'longPercent'
  | 'legGymStopDays'
  | 'heavyLongMinutes'
  | 'scheduledHardPerWeek'
  | 'unpacedEasyMaxMinutes'
  | 'taperMinVolumePercent'
  | 'taperMaxVolumePercent'
  | 'recoveryCycle'
  | 'sessionGrowthPercent'
  | 'stepPerRunM'
  | 'shortRacePeakPercent'
  | 'longFloorMaxPercent'
>;

export function distanceRules(distanceM: number) {
  const distances = STANDARD_PLAN_RULES.distance;
  return Object.hasOwn(distances, distanceM)
    ? distances[distanceM as keyof typeof distances]
    : undefined;
}

export interface TrainingPeriod {
  readonly phase: TrainingPhase;
  readonly startDate: LocalDate;
  readonly endDate: LocalDate;
  readonly volumeFraction: number;
}

export interface CalendarWeek extends TrainingWeek {
  readonly periods: readonly TrainingPeriod[];
  readonly recovery: boolean;
}

export function taperStages(raceDate: LocalDate, days: number): TrainingPeriod[] {
  const startDate = addDays(raceDate, -days);
  const endDate = addDays(raceDate, -1);
  if (days === 7) return [{ phase: 'taper', startDate, endDate, volumeFraction: 0.5 }];

  const midpoint = addDays(startDate, days / 2);
  return [
    { phase: 'taper', startDate, endDate: addDays(midpoint, -1), volumeFraction: 0.6 },
    { phase: 'taper', startDate: midpoint, endDate, volumeFraction: 0.4 },
  ];
}

export function taperWeekAverage(normalWeeks: readonly number[], baselineM: number): number {
  const recent = normalWeeks.slice(-2);
  return recent.length
    ? recent.reduce((sum, meters) => sum + meters, 0) / recent.length
    : baselineM;
}

export function* planCalendar(
  snapshot: PlanPreparationSnapshot,
  taper: readonly TrainingPeriod[],
  easyOnly: boolean,
): Generator<CalendarWeek> {
  const taperStart = taper[0]!.startDate;
  const trainingWeeks = Math.floor(daysBetween(snapshot.today, taperStart) / 7);
  const rules = STANDARD_PLAN_RULES;
  const build = Math.max(1, Math.floor((trainingWeeks * rules.buildPercent) / 100));
  const peak = Math.max(1, Math.floor((trainingWeeks * rules.peakPercent) / 100));
  // Giữ tuần lịch trọn trong từng giai đoạn. Hai phần tuần cụt đi cùng giai đoạn kề.
  const lastFullWeekBoundary = addDays(taperStart, -weekdayIndex(taperStart));
  const peakStart = addDays(lastFullWeekBoundary, -peak * 7);
  const buildStart = addDays(peakStart, -build * 7);

  for (let index = 0; ; index += 1) {
    const week = trainingWeek(snapshot, index);
    if (!week) return;
    const recovery =
      !easyOnly &&
      (index + 1) % rules.recoveryCycle === 0 &&
      daysBetween(week.endDate, taperStart) > rules.recoveryFreeWeeksBeforeTaper * 7;
    const phase =
      week.startDate < buildStart ? 'base' : week.startDate < peakStart ? 'build' : 'peak';
    const periods: TrainingPeriod[] = [];
    if (week.startDate < taperStart) {
      periods.push({
        phase,
        startDate: week.startDate,
        endDate: week.endDate < taperStart ? week.endDate : addDays(taperStart, -1),
        volumeFraction: recovery ? rules.recoveryPercent / 100 : 1,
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
    yield { ...week, periods, recovery };
  }
}

export function nextNormalTarget(
  lastTargetM: number,
  lastNormalM: number,
  weekIndex: number,
  lastWasRecovery: boolean,
  recovery: boolean,
  easyOnly: boolean,
  rules: ScheduleRules = STANDARD_PLAN_RULES,
): number {
  if (recovery) return Math.floor((lastNormalM * rules.recoveryPercent) / 100);
  if (lastWasRecovery) return lastNormalM;
  if (weekIndex === 0 || easyOnly) return lastTargetM;
  return Math.floor((lastNormalM * rules.weeklyGrowthPercent) / 100);
}

/**
 * Km mục tiêu của plan thường theo bậc (spec §4.1, T76, theo Daniels): giữ mức của bậc, chỉ tăng
 * ở đầu mỗi chu kỳ hồi phục. Mỗi bậc tăng tối đa 10% và tối đa `stepPerRunM` cho mỗi buổi.
 */
export function stepTarget(
  blockTargetM: number,
  lastNormalM: number,
  weekIndex: number,
  recovery: boolean,
  easyOnly: boolean,
  runsPerWeek: number,
  ceilingM: number,
  rules: ScheduleRules = STANDARD_PLAN_RULES,
): number {
  if (recovery) return Math.floor((lastNormalM * rules.recoveryPercent) / 100);
  if (easyOnly || weekIndex === 0) return blockTargetM;
  // Vẫn giữ trần tăng 10% so với km đã xếp của tuần thường trước (spec §4.1).
  const growthM = Math.floor((lastNormalM * rules.weeklyGrowthPercent) / 100);
  if (weekIndex % rules.recoveryCycle !== 0) return Math.min(blockTargetM, growthM);
  const stepped = Math.min(growthM, lastNormalM + rules.stepPerRunM * runsPerWeek);
  return Math.min(ceilingM, growthM, Math.max(blockTargetM, stepped));
}

/** Trần V04 của tuần đủ, dùng km đã xếp ở các tuần trước. 0/0 được coi là không tăng. */
export function volumeCeiling(
  history: readonly [number, number, number],
  rules: ScheduleRules = STANDARD_PLAN_RULES,
): number {
  const [older, previous, last] = history;
  if (older + previous === 0) return 0;
  return Math.max(0, Math.ceil(((older + previous) * rules.twoWeekGrowthPercent) / 100 - last) - 1);
}
