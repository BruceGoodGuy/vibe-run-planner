import type { LocalDate } from '@run-planner/contracts';
import { HALF_MARATHON_M, isStandardDistance, MARATHON_M } from '../distances';
import { isMarathonModelBenchmark, marathonModel1TimeS } from '../goal/marathon';
import { riegelTimeS } from '../goal/riegel';
import { addDays } from '../local-date';

/**
 * Chỉ số xu hướng cho màn "Chỉ số" (T27). Hàm thuần: ngày hôm nay truyền vào.
 *
 * Quy tắc app (T27, AI đề xuất, Penn cho tự duyệt 2026-12-17):
 * - Trung bình 7 ngày cần ít nhất 4 ngày có số đo; 28 ngày cần ít nhất 14 ngày (cùng ngưỡng 14
 *   đêm của mức nền HRV, spec §1.2). Thiếu thì trả `null`, không đoán.
 * - Tải 7/28 đo bằng km chạy (spec §6 không nêu đơn vị tải): km 7 ngày chia trung bình tuần của
 *   28 ngày. Chỉ để theo dõi xu hướng, không có ngưỡng an toàn.
 */
export const INSIGHT_RULES = {
  shortWindowDays: 7,
  longWindowDays: 28,
  minShortDays: 4,
  minLongDays: 14,
} as const;

export interface HealthDay {
  readonly localDate: LocalDate;
  readonly restingHr: number | null;
  readonly hrvMs: number | null;
  readonly sleepDurationS: number | null;
}

export interface WindowMean {
  /** Trung bình đã làm tròn: bpm và ms tới đơn vị, giấc ngủ tới phút (giây). */
  readonly mean: number;
  readonly days: number;
}

export interface MetricTrend {
  readonly last7: WindowMean | null;
  readonly last28: WindowMean | null;
}

export interface HealthTrends {
  readonly restingHr: MetricTrend;
  readonly hrvMs: MetricTrend;
  readonly sleepDurationS: MetricTrend;
}

type HealthMetric = keyof HealthTrends;
const ROUND_TO: Record<HealthMetric, number> = { restingHr: 1, hrvMs: 1, sleepDurationS: 60 };

function windowMean(
  days: readonly HealthDay[],
  metric: HealthMetric,
  from: LocalDate,
  today: LocalDate,
  minDays: number,
): WindowMean | null {
  const values: number[] = [];
  for (const day of days) {
    const value = day[metric];
    if (day.localDate < from || day.localDate > today) continue;
    if (value === null || !Number.isFinite(value) || value <= 0) continue;
    values.push(value);
  }
  if (values.length < minDays) return null;
  const step = ROUND_TO[metric];
  const mean = values.reduce((total, value) => total + value, 0) / values.length;
  return { mean: Math.round(mean / step) * step, days: values.length };
}

/** Trung bình 7 và 28 ngày trước hôm nay (không gồm hôm nay, spec §5) của số đo thật. Mỗi ngày tính một lần. */
export function healthTrends(days: readonly HealthDay[], today: LocalDate): HealthTrends {
  const unique = new Map<LocalDate, HealthDay>();
  for (const day of days) unique.set(day.localDate, day);
  const list = [...unique.values()];
  const r = INSIGHT_RULES;
  const until = addDays(today, -1);
  const shortFrom = addDays(today, -r.shortWindowDays);
  const longFrom = addDays(today, -r.longWindowDays);
  const trend = (metric: HealthMetric): MetricTrend => ({
    last7: windowMean(list, metric, shortFrom, until, r.minShortDays),
    last28: windowMean(list, metric, longFrom, until, r.minLongDays),
  });
  return {
    restingHr: trend('restingHr'),
    hrvMs: trend('hrvMs'),
    sleepDurationS: trend('sleepDurationS'),
  };
}

export interface RunDay {
  readonly localDate: LocalDate;
  readonly distanceM: number;
}

export interface LoadTrend {
  readonly last7Km: number;
  /** Km trung bình mỗi tuần trong 28 ngày. */
  readonly weeklyAvg28Km: number;
  /** Km 7 ngày chia trung bình tuần 28 ngày, làm tròn 2 chữ số. `null` khi 28 ngày không chạy. */
  readonly ratio: number | null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Tỉ lệ tải 7/28 theo km (spec §6: chỉ để theo dõi xu hướng tải). */
export function loadTrend(runs: readonly RunDay[], today: LocalDate): LoadTrend {
  const r = INSIGHT_RULES;
  const shortFrom = addDays(today, -(r.shortWindowDays - 1));
  const longFrom = addDays(today, -(r.longWindowDays - 1));
  let shortM = 0;
  let longM = 0;
  for (const { localDate, distanceM } of runs) {
    if (!Number.isFinite(distanceM) || distanceM <= 0) continue;
    if (localDate > today || localDate < longFrom) continue;
    longM += distanceM;
    if (localDate >= shortFrom) shortM += distanceM;
  }
  const weeks = r.longWindowDays / r.shortWindowDays;
  const chronicM = longM / weeks;
  return {
    last7Km: round1(shortM / 1000),
    weeklyAvg28Km: round1(chronicM / 1000),
    ratio: chronicM > 0 ? Math.round((shortM / chronicM) * 100) / 100 : null,
  };
}

export const PREDICTION_DISTANCES_M = [5000, 10000, HALF_MARATHON_M, MARATHON_M] as const;

export type RacePrediction =
  | {
      readonly distanceM: number;
      readonly status: 'predicted';
      readonly timeS: number;
      readonly method: 'benchmark' | 'riegel' | 'marathon_model_1';
    }
  | {
      readonly distanceM: number;
      readonly status: 'unavailable';
      readonly reason: 'MARATHON_BENCHMARK_DISTANCE' | 'MISSING_WEEKLY_KM';
    };

export interface PredictionBenchmark {
  readonly distanceM: number;
  readonly timeS: number;
}

/**
 * Dự đoán thành tích từ mốc hợp lệ (spec §3.1): Riegel k = 1,07 tới HM, Model 1 của Vickers &
 * Vertosick 2016 cho marathon. Làm tròn lên tới giây. Mốc không phải cự ly chuẩn thì trả `[]`.
 */
export function racePredictions(
  benchmark: PredictionBenchmark,
  avgWeeklyKm: number | undefined,
): RacePrediction[] {
  const fromM = benchmark.distanceM;
  if (!isStandardDistance(fromM)) return [];
  return PREDICTION_DISTANCES_M.map((distanceM): RacePrediction => {
    if (distanceM === fromM) {
      return {
        distanceM,
        status: 'predicted',
        timeS: Math.ceil(benchmark.timeS),
        method: 'benchmark',
      };
    }
    if (distanceM === MARATHON_M) {
      if (!isMarathonModelBenchmark(fromM)) {
        return { distanceM, status: 'unavailable', reason: 'MARATHON_BENCHMARK_DISTANCE' };
      }
      if (avgWeeklyKm === undefined || !Number.isFinite(avgWeeklyKm) || avgWeeklyKm < 0) {
        return { distanceM, status: 'unavailable', reason: 'MISSING_WEEKLY_KM' };
      }
      return {
        distanceM,
        status: 'predicted',
        timeS: Math.ceil(marathonModel1TimeS(fromM, benchmark.timeS, avgWeeklyKm)),
        method: 'marathon_model_1',
      };
    }
    return {
      distanceM,
      status: 'predicted',
      timeS: Math.ceil(riegelTimeS(fromM, benchmark.timeS, distanceM)),
      method: 'riegel',
    };
  });
}

export type CriterionStatus = 'pass' | 'flag' | 'fail' | 'insufficient_data';

export interface ReviewWorkout {
  readonly id: string;
  readonly date: LocalDate;
  readonly purpose: string;
  readonly distanceM: number;
}

export interface ReviewRun {
  readonly localDate: LocalDate;
  readonly distanceM: number;
  /** Bài kế hoạch đã ghép (T21) và trạng thái từng tiêu chí; `null` khi chưa ghép. */
  readonly matched: {
    readonly workoutId: string;
    readonly statuses: readonly CriterionStatus[];
  } | null;
}

export interface PurposeReview {
  readonly purpose: string;
  readonly planned: number;
  readonly matched: number;
  /** Bài ghép được mà mọi tiêu chí đều Đạt. */
  readonly allPass: number;
  /** Có tiêu chí Gắn cờ, không có Không đạt. */
  readonly flagged: number;
  readonly failed: number;
  /** Còn tiêu chí thiếu dữ liệu, không có Không đạt hay Gắn cờ. */
  readonly insufficient: number;
}

export interface PlanReview {
  readonly from: LocalDate;
  readonly through: LocalDate;
  readonly plannedWorkouts: number;
  readonly matchedWorkouts: number;
  readonly plannedKm: number;
  readonly actualKm: number;
  readonly byPurpose: readonly PurposeReview[];
}

/**
 * Đánh giá plan tới hôm nay (spec §11.3): đếm theo loại bài, không gộp thành điểm tổng.
 * `startDate` là ngày bắt đầu plan. Bài sau hôm nay chưa tính.
 */
export function planReview(
  startDate: LocalDate,
  workouts: readonly ReviewWorkout[],
  runs: readonly ReviewRun[],
  today: LocalDate,
): PlanReview {
  const due = workouts.filter(({ date }) => date >= startDate && date <= today);
  const dueIds = new Map(due.map((workout) => [workout.id, workout]));
  const counts = new Map<string, PurposeReview>();
  const bump = (purpose: string, change: Partial<Omit<PurposeReview, 'purpose'>>) => {
    const current = counts.get(purpose) ?? {
      purpose,
      planned: 0,
      matched: 0,
      allPass: 0,
      flagged: 0,
      failed: 0,
      insufficient: 0,
    };
    const next = { ...current };
    for (const key of Object.keys(change) as (keyof typeof change)[]) {
      next[key] = current[key] + (change[key] ?? 0);
    }
    counts.set(purpose, next);
  };
  let plannedM = 0;
  for (const workout of due) {
    plannedM += workout.distanceM;
    bump(workout.purpose, { planned: 1 });
  }
  let actualM = 0;
  const seen = new Set<string>();
  for (const run of runs) {
    if (run.localDate < startDate || run.localDate > today) continue;
    if (Number.isFinite(run.distanceM) && run.distanceM > 0) actualM += run.distanceM;
    const workout = run.matched && dueIds.get(run.matched.workoutId);
    if (!workout || !run.matched || seen.has(workout.id)) continue;
    seen.add(workout.id);
    const { statuses } = run.matched;
    bump(workout.purpose, {
      matched: 1,
      failed: statuses.includes('fail') ? 1 : 0,
      flagged: !statuses.includes('fail') && statuses.includes('flag') ? 1 : 0,
      insufficient:
        !statuses.some((status) => status === 'fail' || status === 'flag') &&
        statuses.includes('insufficient_data')
          ? 1
          : 0,
      allPass: statuses.length > 0 && statuses.every((status) => status === 'pass') ? 1 : 0,
    });
  }
  return {
    from: startDate,
    through: today,
    plannedWorkouts: due.length,
    matchedWorkouts: seen.size,
    plannedKm: round1(plannedM / 1000),
    actualKm: round1(actualM / 1000),
    byPurpose: [...counts.values()],
  };
}
