import type { LocalDate, PlanPreparationSnapshot } from '@run-planner/contracts';
import { addDays, daysBetween } from '../local-date';
import { taperWeekAverage, type TrainingPeriod } from './plan-calendar';
import { averageWeeklyKm, weekdayIndex } from './standard-plan';

export function availableSlots(
  snapshot: Pick<PlanPreparationSnapshot, 'availability'>,
  start: LocalDate,
  end: LocalDate,
) {
  const weekdays = new Set(snapshot.availability.map(({ weekday }) => weekday));
  let count = 0;
  for (let offset = 0; offset <= daysBetween(start, end); offset += 1) {
    if (weekdays.has(weekdayIndex(addDays(start, offset)) + 1)) count += 1;
  }
  return count;
}

/**
 * Mốc taper: TB km quy đổi đủ tuần của hai tuần thường gần nhất trước taper (spec §4.1). Lịch
 * Crazy bỏ tuần không có bài và tuần còn nằm trong phần test và hồi phục.
 */
export function taperReference(
  snapshot: Pick<PlanPreparationSnapshot, 'availability' | 'weeklyKm'>,
  weeks: readonly {
    readonly startDate: LocalDate;
    readonly endDate: LocalDate;
    readonly recovery: boolean;
    readonly periods: readonly Pick<TrainingPeriod, 'phase'>[];
  }[],
  fullWeekM: readonly number[],
  crazy: { readonly testDate: LocalDate | null } | null,
): number {
  const recoveryEnd = crazy?.testDate ? addDays(crazy.testDate, 1) : null;
  const normal: number[] = [];
  for (const [index, week] of weeks.entries()) {
    if (week.periods.some(({ phase }) => phase === 'taper')) break;
    const meters = fullWeekM[index]!;
    if (
      !week.recovery &&
      availableSlots(snapshot, week.startDate, week.endDate) > 0 &&
      (!crazy || (meters > 0 && (!recoveryEnd || week.endDate > recoveryEnd)))
    )
      normal.push(meters);
  }
  return taperWeekAverage(normal, Math.floor(averageWeeklyKm(snapshot.weeklyKm) * 1000));
}
