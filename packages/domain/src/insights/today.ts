import type { LocalDate } from '@run-planner/contracts';
import { addDays } from '../local-date';
import { weekdayIndex } from '../plan/standard-plan';
import { INSIGHT_RULES, type HealthDay, type RunDay, type WindowMean } from './insights';

/**
 * Màn Hôm nay (T25). Hàm thuần: ngày hôm nay truyền vào.
 *
 * Không có "điểm sẵn sàng" tổng hợp: spec chưa có công thức hay trọng số (§11.3 cũng tránh điểm
 * tổng). Mỗi tín hiệu hiện riêng, so với trung bình 7 ngày trước đó của chính người dùng
 * (quy tắc app: cần ít nhất 4 ngày đo, như màn Chỉ số).
 */
export interface TodayWorkout {
  readonly date: LocalDate;
  readonly purpose: string;
  readonly title?: string | undefined;
  readonly distanceM: number;
  readonly durationS: number;
  readonly hard: boolean;
}

export interface TodaySignal {
  /** Số đo của hôm nay (giấc ngủ đêm qua, HRV đêm qua, nhịp tim nghỉ sáng nay). */
  readonly last: number | null;
  /** Trung bình 7 ngày trước hôm nay, làm tròn như màn Chỉ số. */
  readonly avg7: WindowMean | null;
  /** Số đo 14 ngày, cũ trước, ngày cuối là hôm nay; `null` là ngày không đo (T66). */
  readonly series: readonly (number | null)[];
}

export interface TodayWeekDay {
  readonly date: LocalDate;
  readonly plannedKm: number;
  readonly actualKm: number;
}

export interface TodayOverview {
  /** Tuần thứ mấy của plan; `null` khi không có plan hoặc hôm nay ngoài plan. */
  readonly planWeek: { readonly number: number; readonly total: number } | null;
  readonly workout: TodayWorkout | null;
  readonly week: {
    readonly days: readonly TodayWeekDay[];
    readonly plannedKm: number;
    readonly actualKm: number;
    /** Bài kế hoạch trong tuần lịch (thứ Hai tới Chủ nhật). */
    readonly plannedSessions: number;
    /** Bài đã tới ngày và có buổi chạy cùng ngày. */
    readonly doneSessions: number;
  };
  readonly signals: {
    readonly sleepDurationS: TodaySignal;
    readonly hrvMs: TodaySignal;
    readonly restingHr: TodaySignal;
  };
}

const round1 = (value: number) => Math.round(value * 10) / 10;
/** Số ngày của đường xu hướng nhỏ trên màn Hôm nay (T66). */
export const SERIES_DAYS = 14;
type Metric = keyof TodayOverview['signals'];
const ROUND_TO: Record<Metric, number> = { restingHr: 1, hrvMs: 1, sleepDurationS: 60 };

function signal(byDate: Map<LocalDate, HealthDay>, metric: Metric, today: LocalDate): TodaySignal {
  const valid = (value: number | null | undefined): value is number =>
    value != null && Number.isFinite(value) && value > 0;
  const current = byDate.get(today)?.[metric];
  const values: number[] = [];
  for (let offset = 1; offset <= INSIGHT_RULES.shortWindowDays; offset++) {
    const value = byDate.get(addDays(today, -offset))?.[metric];
    if (valid(value)) values.push(value);
  }
  const step = ROUND_TO[metric];
  const avg7 =
    values.length >= INSIGHT_RULES.minShortDays
      ? {
          mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length / step) * step,
          days: values.length,
        }
      : null;
  const series = Array.from({ length: SERIES_DAYS }, (_, index) => {
    const value = byDate.get(addDays(today, index - SERIES_DAYS + 1))?.[metric];
    return valid(value) ? value : null;
  });
  return { last: valid(current) ? current : null, avg7, series };
}

export function todayOverview(
  today: LocalDate,
  plan: {
    readonly weeks: readonly { readonly startDate: LocalDate; readonly endDate: LocalDate }[];
    readonly workouts: readonly TodayWorkout[];
  } | null,
  runs: readonly RunDay[],
  health: readonly HealthDay[],
): TodayOverview {
  const monday = addDays(today, -weekdayIndex(today));
  const dates = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const planned = new Map<LocalDate, TodayWorkout>();
  for (const workout of plan?.workouts ?? []) planned.set(workout.date, workout);
  const ran = new Map<LocalDate, number>();
  for (const { localDate, distanceM } of runs) {
    if (!Number.isFinite(distanceM) || distanceM <= 0) continue;
    ran.set(localDate, (ran.get(localDate) ?? 0) + distanceM);
  }
  const days = dates.map((date) => ({
    date,
    plannedKm: round1((planned.get(date)?.distanceM ?? 0) / 1000),
    actualKm: date <= today ? round1((ran.get(date) ?? 0) / 1000) : 0,
  }));
  const weekPlanned = dates.filter((date) => planned.has(date));
  const index =
    plan?.weeks.findIndex(({ startDate, endDate }) => today >= startDate && today <= endDate) ?? -1;
  const byDate = new Map<LocalDate, HealthDay>(health.map((day) => [day.localDate, day]));
  return {
    planWeek: plan && index >= 0 ? { number: index + 1, total: plan.weeks.length } : null,
    workout: planned.get(today) ?? null,
    week: {
      days,
      plannedKm: round1(days.reduce((total, day) => total + day.plannedKm, 0)),
      actualKm: round1(days.reduce((total, day) => total + day.actualKm, 0)),
      plannedSessions: weekPlanned.length,
      doneSessions: weekPlanned.filter((date) => date <= today && ran.has(date)).length,
    },
    signals: {
      sleepDurationS: signal(byDate, 'sleepDurationS', today),
      hrvMs: signal(byDate, 'hrvMs', today),
      restingHr: signal(byDate, 'restingHr', today),
    },
  };
}
