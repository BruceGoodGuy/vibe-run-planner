import type { LocalDate } from '@run-planner/contracts';
import { addDays } from '../local-date';
import { weekdayIndex } from '../plan/standard-plan';

/** Khung thời gian của các chỉ số bổ sung (spec §6, T64). */
export const EXTRA_METRIC_RULES = {
  /** VO2 max: số tuần gần nhất (gồm tuần này) để vẽ xu hướng. */
  vo2maxWeeks: 6,
  /** Heatmap độ khó: số tuần gần nhất (gồm tuần này). */
  loadWeeks: 5,
} as const;

export interface Vo2maxDay {
  readonly localDate: LocalDate;
  readonly vo2max?: number | null;
}

export interface Vo2maxTrend {
  /** Số đo gần nhất trong khung, làm tròn tới 1 chữ số thập phân. */
  readonly latest: { readonly date: LocalDate; readonly value: number } | null;
  /** Mỗi tuần (thứ Hai) lấy số đo cuối cùng trong tuần; tuần không có số đo là `null`. */
  readonly weeks: readonly { readonly weekStart: LocalDate; readonly value: number | null }[];
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Thứ Hai của tuần chứa `date`. */
const mondayOf = (date: LocalDate) => addDays(date, -weekdayIndex(date));

/**
 * Xu hướng VO2 max chạy bộ của Garmin (T64): app không tính VO2 max, chỉ lấy số Garmin ghi lại và
 * xếp theo tuần. Hàm thuần: `today` truyền vào.
 */
export function vo2maxTrend(days: readonly Vo2maxDay[], today: LocalDate): Vo2maxTrend {
  const firstMonday = addDays(mondayOf(today), -7 * (EXTRA_METRIC_RULES.vo2maxWeeks - 1));
  const valid = days
    .filter(
      ({ localDate, vo2max }) =>
        localDate >= firstMonday &&
        localDate <= today &&
        typeof vo2max === 'number' &&
        Number.isFinite(vo2max) &&
        vo2max > 0,
    )
    .sort((a, b) => a.localDate.localeCompare(b.localDate));
  const weeks = Array.from({ length: EXTRA_METRIC_RULES.vo2maxWeeks }, (_, i) => {
    const weekStart = addDays(firstMonday, 7 * i);
    const weekEnd = addDays(weekStart, 6);
    const last = valid
      .filter(({ localDate }) => localDate >= weekStart && localDate <= weekEnd)
      .at(-1);
    return { weekStart, value: last ? round1(last.vo2max as number) : null };
  });
  const last = valid.at(-1);
  return {
    latest: last ? { date: last.localDate, value: round1(last.vo2max as number) } : null,
    weeks,
  };
}

export interface LoadRun {
  readonly localDate: LocalDate;
  /** Tải buổi tập session-RPE (RPE × phút, Foster 2001); `null` khi chưa có RPE. */
  readonly sessionLoad: number | null;
}

export interface LoadDay {
  readonly date: LocalDate;
  /** Tổng tải các buổi có RPE trong ngày; `null` khi ngày không có buổi chạy nào. */
  readonly load: number | null;
  readonly runs: number;
  /** Số buổi trong ngày chưa có RPE (không được cộng vào tải). */
  readonly missingRpe: number;
}

export interface LoadHeatmap {
  readonly weeks: readonly {
    readonly weekStart: LocalDate;
    readonly days: readonly LoadDay[];
    readonly total: number;
  }[];
  /** Ngày tải cao nhất trong khung; 0 khi chưa có tải. Dùng để tô đậm nhạt, không là ngưỡng. */
  readonly maxDayLoad: number;
  /** Tuần có tổng tải lớn nhất; `null` khi chưa có tải. */
  readonly hardestWeekStart: LocalDate | null;
}

/**
 * Heatmap độ khó theo ngày (T64, spec §6): độ khó một ngày là tổng tải session-RPE của các buổi
 * chạy đã qua. Chỉ dùng dữ liệu thật, không ước tính RPE cho bài sắp tới. Ngày sau hôm nay để trống.
 */
export function loadHeatmap(runs: readonly LoadRun[], today: LocalDate): LoadHeatmap {
  const firstMonday = addDays(mondayOf(today), -7 * (EXTRA_METRIC_RULES.loadWeeks - 1));
  const byDate = new Map<LocalDate, { load: number; runs: number; missing: number }>();
  for (const { localDate, sessionLoad } of runs) {
    if (localDate < firstMonday || localDate > today) continue;
    const day = byDate.get(localDate) ?? { load: 0, runs: 0, missing: 0 };
    day.runs += 1;
    if (sessionLoad !== null && Number.isFinite(sessionLoad) && sessionLoad >= 0)
      day.load += sessionLoad;
    else day.missing += 1;
    byDate.set(localDate, day);
  }
  let maxDayLoad = 0;
  let hardest: { weekStart: LocalDate; total: number } | null = null;
  const weeks = Array.from({ length: EXTRA_METRIC_RULES.loadWeeks }, (_, w) => {
    const weekStart = addDays(firstMonday, 7 * w);
    const days = Array.from({ length: 7 }, (_, d): LoadDay => {
      const date = addDays(weekStart, d);
      const day = byDate.get(date);
      if (!day) return { date, load: null, runs: 0, missingRpe: 0 };
      const load = Math.round(day.load);
      maxDayLoad = Math.max(maxDayLoad, load);
      return { date, load, runs: day.runs, missingRpe: day.missing };
    });
    const total = days.reduce((sum, { load }) => sum + (load ?? 0), 0);
    if (total > 0 && (!hardest || total > hardest.total)) hardest = { weekStart, total };
    return { weekStart, days, total };
  });
  return {
    weeks,
    maxDayLoad,
    hardestWeekStart: (hardest as { weekStart: LocalDate } | null)?.weekStart ?? null,
  };
}
