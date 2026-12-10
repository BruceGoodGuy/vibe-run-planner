import {
  err,
  ok,
  type GoalBreakdown,
  type LocalDate,
  type PlanPreparationSnapshot,
  type Result,
} from '@run-planner/contracts';
import { checkBenchmarkValidity, type BenchmarkFlag } from '../benchmark/validity';
import { isStandardDistance } from '../distances';
import { ENGINE_VERSION } from '../engine-version';
import { computeGoal, type GoalError } from '../goal/goal';
import { addDays, daysBetween } from '../local-date';
import { trainingPaces, type PaceRange, type TrainingPaces } from '../vdot/training-paces';
import { vdotFromPerformance, type VdotError, type VdotResult } from '../vdot/vdot';
import { hrZones, type HrZoneError, type HrZones } from '../zones/hr-zones';

export interface TrainingWeek {
  readonly startDate: LocalDate;
  readonly endDate: LocalDate;
  readonly partial: boolean;
  readonly slots: readonly { date: LocalDate; maxMinutes: number }[];
}

interface PreparationBase {
  readonly engineVersion: number;
  readonly avgWeeklyKm: number;
  readonly benchmark: VdotResult;
}

export type StandardPlanPreparation = PreparationBase &
  (
    | {
        readonly intensity: 'standard';
        readonly trainingPaces: TrainingPaces;
        readonly hrZones: HrZones;
        readonly goal: GoalBreakdown;
      }
    | {
        readonly intensity: 'easy_only';
        readonly advisory: 'CONSULT_DOCTOR';
        readonly easyPace: PaceRange;
      }
  );

export type PlanPreparationError =
  | {
      readonly code: GoalError | VdotError | HrZoneError | 'NO_AVAILABLE_TRAINING_DAY';
    }
  | {
      readonly code: 'BENCHMARK_TEST_REQUIRED' | 'BENCHMARK_TEST_BLOCKED_BY_PAR_Q';
      readonly flags: readonly BenchmarkFlag[];
    };

// 1970-01-05 là thứ Hai. Dùng LocalDate, không dùng múi giờ của máy chạy.
const MONDAY = '1970-01-05' as LocalDate;
const DAYS_PER_WEEK = 7;

export function weekdayIndex(date: LocalDate): number {
  const day = daysBetween(MONDAY, date);
  return ((day % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK;
}

export function averageWeeklyKm(weeklyKm: readonly number[]): number {
  return weeklyKm.slice(-4).reduce((total, km) => total + km, 0) / 4;
}

/**
 * Đọc tuần lịch theo chỉ số từ 0. Hai đầu được cắt vào cửa sổ [today, race.date).
 * Race được xử lý riêng. Các slot chỉ thể hiện thời gian rảnh để xếp bài.
 */
export function trainingWeek(
  { today, race, availability }: PlanPreparationSnapshot,
  weekIndex: number,
): TrainingWeek | null {
  if (!Number.isSafeInteger(weekIndex) || weekIndex < 0) return null;
  const daysToRace = daysBetween(today, race.date);
  const firstWeekday = weekdayIndex(today);
  const mondayOffset = weekIndex * DAYS_PER_WEEK - firstWeekday;
  const startOffset = Math.max(0, mondayOffset);
  const endOffset = Math.min(daysToRace, mondayOffset + DAYS_PER_WEEK);
  if (startOffset >= endOffset) return null;
  return {
    startDate: addDays(today, startOffset),
    endDate: addDays(today, endOffset - 1),
    partial: endOffset - startOffset < DAYS_PER_WEEK,
    slots: [...availability]
      .sort((a, b) => a.weekday - b.weekday)
      .flatMap(({ weekday, maxMinutes }) => {
        const offset = mondayOffset + weekday - 1;
        return offset >= startOffset && offset < endOffset
          ? [{ date: addDays(today, offset), maxMinutes }]
          : [];
      }),
  };
}

/** Tiền xử lý mốc, mức nền và vùng tập theo spec §1.1, §2–4. */
export function prepareStandardPlan(
  snapshot: PlanPreparationSnapshot,
): Result<StandardPlanPreparation, PlanPreparationError> {
  const { today, race, availability, benchmark, weeklyKm, longestRunKm, heartRate, parQPositive } =
    snapshot;
  const daysToRace = daysBetween(today, race.date);
  if (daysToRace <= 0) return err({ code: 'RACE_NOT_IN_FUTURE' });
  if (!isStandardDistance(race.distanceM)) return err({ code: 'UNSUPPORTED_DISTANCE' });

  const firstWeekday = weekdayIndex(today);
  const hasTrainingDay = availability.some(
    ({ weekday }) => (weekday - 1 - firstWeekday + DAYS_PER_WEEK) % DAYS_PER_WEEK < daysToRace,
  );
  if (!hasTrainingDay) return err({ code: 'NO_AVAILABLE_TRAINING_DAY' });

  const validity = benchmark && checkBenchmarkValidity(benchmark, today);
  if (!benchmark || !validity || !validity.usable) {
    return err({
      code: parQPositive ? 'BENCHMARK_TEST_BLOCKED_BY_PAR_Q' : 'BENCHMARK_TEST_REQUIRED',
      flags: validity ? validity.flags : [],
    });
  }

  const vdot = vdotFromPerformance(benchmark);
  if (!vdot.ok) return err({ code: vdot.error });
  const paces = trainingPaces(vdot.value.vdot);
  if (!paces.ok) return err({ code: paces.error });

  const avgWeeklyKm = averageWeeklyKm(weeklyKm);
  const base = { engineVersion: ENGINE_VERSION, avgWeeklyKm, benchmark: vdot.value };
  if (parQPositive) {
    return ok({
      ...base,
      intensity: 'easy_only',
      advisory: 'CONSULT_DOCTOR',
      easyPace: paces.value.easy,
    });
  }
  const zones = hrZones(heartRate);
  if (!zones.ok) return err({ code: zones.error });
  const goal = computeGoal(
    { benchmark, race, mode: 'standard', training4w: { avgWeeklyKm, longestRunKm } },
    today,
  );
  if (!goal.ok) return err({ code: goal.error });
  return ok({
    ...base,
    intensity: 'standard',
    trainingPaces: paces.value,
    hrZones: zones.value,
    goal: goal.value,
  });
}
