import type { LocalDate } from '@run-planner/contracts';
import { addDays } from '../local-date';
import type { HealthDay } from './insights';

/** Ngưỡng mức sẵn sàng (spec §5, T65). */
export const READINESS_RULES = {
  shortDays: 7,
  minShortDays: 4,
  hrvBaselineDays: 60,
  minHrvBaselineDays: 14,
  /** Smallest worthwhile change: 0,5 × SD (Plews 2012). */
  swcSd: 0.5,
  restingBaselineDays: 28,
  minRestingBaselineDays: 14,
  restingRiseBpm: 5,
  minSleepS: 7 * 3600,
} as const;

/** Đề xuất theo HRV chỉ xét bài nặng hôm nay và ngày mai (spec §5), số ngày lệch so với hôm nay. */
export const READINESS_PROPOSAL_WINDOW = { from: 0, to: 1 } as const;

export type ReadinessLevel = 'low' | 'moderate' | 'high';
export type HrvStatus = 'low' | 'normal' | 'high';

export interface Readiness {
  /** `null`: không tính được tín hiệu nào. */
  readonly level: ReadinessLevel | null;
  readonly hrv: {
    readonly status: HrvStatus;
    /** Các giá trị đổi lại về ms (e^ln), làm tròn tới đơn vị để hiển thị. */
    readonly mean7Ms: number;
    readonly lowMs: number;
    readonly highMs: number;
    readonly nights7: number;
    readonly baselineNights: number;
  } | null;
  readonly restingHr: {
    readonly mean7: number;
    readonly baseline: number;
    readonly flagged: boolean;
  } | null;
  readonly sleep: { readonly mean7S: number; readonly flagged: boolean } | null;
}

function values(
  byDate: ReadonlyMap<LocalDate, HealthDay>,
  key: 'hrvMs' | 'restingHr' | 'sleepDurationS',
  from: LocalDate,
  to: LocalDate,
): number[] {
  const out: number[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const value = byDate.get(date)?.[key];
    if (value !== null && value !== undefined && Number.isFinite(value) && value > 0)
      out.push(value);
  }
  return out;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function sampleSd(xs: readonly number[]): number {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((total, x) => total + (x - m) ** 2, 0) / (xs.length - 1));
}

/**
 * Dải HRV bình thường μ ± 0,5σ của ln(HRV) trong 60 ngày trước hôm nay (spec §5). Cần ít nhất 14
 * đêm; không cần cửa sổ 7 ngày nên dùng được cho biểu đồ (T64).
 */
export function hrvBand(
  days: readonly HealthDay[],
  today: LocalDate,
): { lowMs: number; highMs: number; baselineNights: number } | null {
  const r = READINESS_RULES;
  const byDate = new Map<LocalDate, HealthDay>(days.map((day) => [day.localDate, day]));
  const base = values(byDate, 'hrvMs', addDays(today, -r.hrvBaselineDays), addDays(today, -1)).map(
    Math.log,
  );
  if (base.length < r.minHrvBaselineDays) return null;
  const mu = mean(base);
  const band = r.swcSd * sampleSd(base);
  return {
    lowMs: Math.round(Math.exp(mu - band)),
    highMs: Math.round(Math.exp(mu + band)),
    baselineNights: base.length,
  };
}

/** Mức sẵn sàng hôm nay theo spec §5 (T65). Hàm thuần: `today` truyền vào. */
export function readiness(days: readonly HealthDay[], today: LocalDate): Readiness {
  const r = READINESS_RULES;
  const byDate = new Map<LocalDate, HealthDay>(days.map((day) => [day.localDate, day]));
  const shortFrom = addDays(today, -(r.shortDays - 1));
  const yesterday = addDays(today, -1);

  let hrv: Readiness['hrv'] = null;
  const hrvShort = values(byDate, 'hrvMs', shortFrom, today).map(Math.log);
  const hrvBase = values(byDate, 'hrvMs', addDays(today, -r.hrvBaselineDays), yesterday).map(
    Math.log,
  );
  if (hrvShort.length >= r.minShortDays && hrvBase.length >= r.minHrvBaselineDays) {
    const mu = mean(hrvBase);
    const band = r.swcSd * sampleSd(hrvBase);
    const m7 = mean(hrvShort);
    hrv = {
      status: m7 < mu - band ? 'low' : m7 > mu + band ? 'high' : 'normal',
      mean7Ms: Math.round(Math.exp(m7)),
      lowMs: Math.round(Math.exp(mu - band)),
      highMs: Math.round(Math.exp(mu + band)),
      nights7: hrvShort.length,
      baselineNights: hrvBase.length,
    };
  }

  let restingHr: Readiness['restingHr'] = null;
  const rhrShort = values(byDate, 'restingHr', shortFrom, today);
  const rhrBase = values(byDate, 'restingHr', addDays(today, -r.restingBaselineDays), yesterday);
  if (rhrShort.length >= r.minShortDays && rhrBase.length >= r.minRestingBaselineDays) {
    const m7 = mean(rhrShort);
    const base = mean(rhrBase);
    restingHr = {
      mean7: Math.round(m7),
      baseline: Math.round(base),
      flagged: m7 - base >= r.restingRiseBpm,
    };
  }

  let sleep: Readiness['sleep'] = null;
  const sleepShort = values(byDate, 'sleepDurationS', shortFrom, today);
  if (sleepShort.length >= r.minShortDays) {
    const m7 = mean(sleepShort);
    sleep = { mean7S: Math.round(m7 / 60) * 60, flagged: m7 < r.minSleepS };
  }

  const flags = [hrv?.status === 'low', restingHr?.flagged, sleep?.flagged].filter(Boolean).length;
  const level: ReadinessLevel | null =
    !hrv && !restingHr && !sleep
      ? null
      : hrv?.status === 'low' || flags >= 2
        ? 'low'
        : flags === 1
          ? 'moderate'
          : 'high';
  return { level, hrv, restingHr, sleep };
}
