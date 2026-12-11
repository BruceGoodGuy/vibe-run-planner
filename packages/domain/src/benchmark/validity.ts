import type { BenchmarkFlagCode, LocalDate } from '@run-planner/contracts';
import { addDays, daysBetween } from '../local-date';

/** Một buổi race hoặc test được xét làm mốc thành tích (spec §1.1, §2.2). */
export interface BenchmarkCandidate {
  readonly date: LocalDate;
  readonly distanceM: number;
  readonly timeS: number;
  /** RPE cả buổi (0–10), từ check-in. */
  readonly rpe?: number;
  /** Penn xác nhận activity đã lưu là bài hết sức (T11, câu trả lời 2). */
  readonly effortConfirmedByPenn?: true;
  /** Nhịp tim trung bình nửa sau bài (bpm). */
  readonly secondHalfAvgHr?: number;
  /** HRmax ĐO ĐƯỢC (cao nhất trong 12 tháng ở bài hết sức). Không bao giờ là 220 − tuổi. */
  readonly measuredHrMax?: number;
  readonly temperatureC?: number;
  readonly elevationGainM?: number;
  readonly gpsStable?: boolean;
  /** Quãng đường đã được đo chuẩn (đường đua, race có chứng nhận). */
  readonly distanceCertified?: boolean;
  readonly sleepHoursNightBefore?: number;
  /** Có tập chân trong 48 giờ trước buổi này không. */
  readonly legGymWithin48h?: boolean;
}

/** Mã cờ khai báo ở contracts (một nguồn cho domain, API và giao diện). */
export type FlagCode = BenchmarkFlagCode;

/**
 * `block`: không được dùng làm mốc. `warn`: dùng được nhưng gắn cờ (spec §2.2).
 * `actual` là `null` khi thiếu dữ liệu: app không đoán (nguyên tắc 3).
 */
export interface BenchmarkFlag {
  readonly code: FlagCode;
  readonly severity: 'block' | 'warn';
  readonly actual: number | boolean | string | null;
  readonly threshold: number | string | null;
}

export interface BenchmarkValidity {
  readonly usable: boolean;
  readonly flags: readonly BenchmarkFlag[];
}

/** Ngưỡng của spec §1.1 và §2.2. Đổi ngưỡng là đổi quy tắc: tăng ENGINE_VERSION. */
export const BENCHMARK_RULES = {
  minDistanceM: 3000,
  maxAgeDays: 42, // 6 tuần
  minRpe: 9,
  minSecondHalfHrFraction: 0.9,
  maxTemperatureC: 28,
  /** Quy tắc app (Penn 2026-12-07, giữ 2026-12-08): nóng hơn thì mốc kém đại diện, không dùng. */
  maxUsableTemperatureC: 32,
  maxGainPer5kmM: 30,
  minSleepHours: 6,
} as const;

/** Số hữu hạn trong [min, max]; `undefined` là thiếu dữ liệu (hợp lệ). */
const inRange = (x: number | undefined, min: number, max: number) =>
  x === undefined || (Number.isFinite(x) && x >= min && x <= max);

/**
 * Dữ liệu hỏng (NaN, Infinity, âm, ngoài miền) là lỗi lập trình: lớp ngoài phải validate bằng Zod.
 * Không để lọt vì so sánh với NaN luôn false, cổng sẽ "mở" sai (fail-open).
 * Thông điệp chỉ nêu tên trường, không nhúng giá trị (dữ liệu sức khoẻ có thể lọt vào log).
 */
function assertValidCandidate(c: BenchmarkCandidate): void {
  const checks: readonly [string, boolean][] = [
    ['distanceM', Number.isFinite(c.distanceM) && c.distanceM > 0],
    ['timeS', Number.isFinite(c.timeS) && c.timeS > 0],
    ['rpe', inRange(c.rpe, 0, 10)],
    ['secondHalfAvgHr', inRange(c.secondHalfAvgHr, 1, 300)],
    ['measuredHrMax', inRange(c.measuredHrMax, 1, 300)],
    ['temperatureC', inRange(c.temperatureC, -60, 60)],
    ['elevationGainM', inRange(c.elevationGainM, 0, 100000)],
    ['sleepHoursNightBefore', inRange(c.sleepHoursNightBefore, 0, 24)],
  ];
  for (const [field, ok] of checks) {
    if (!ok) throw new RangeError(`checkBenchmarkValidity: ${field} không hợp lệ`);
  }
}

/**
 * Xét một buổi có dùng làm mốc được không. Hàm thuần, `today` truyền vào.
 *
 * Thiếu dữ liệu (quyết định T12, Penn duyệt): điều kiện bắt buộc (hết sức, leo dốc, GPS) thiếu
 * số liệu thì `block`; điều kiện "dùng được nhưng gắn cờ" (nhiệt, giấc ngủ, gym chân) thiếu
 * số liệu thì `warn`.
 */
export function checkBenchmarkValidity(c: BenchmarkCandidate, today: LocalDate): BenchmarkValidity {
  assertValidCandidate(c);
  const r = BENCHMARK_RULES;
  const flags: BenchmarkFlag[] = [];
  const block = (
    code: FlagCode,
    actual: BenchmarkFlag['actual'],
    threshold: BenchmarkFlag['threshold'],
  ) => flags.push({ code, severity: 'block', actual, threshold });
  const warn = (
    code: FlagCode,
    actual: BenchmarkFlag['actual'],
    threshold: BenchmarkFlag['threshold'],
  ) => flags.push({ code, severity: 'warn', actual, threshold });

  // Ngày: LocalDate YYYY-MM-DD so sánh được theo thứ tự chuỗi.
  if (c.date > today) block('IN_FUTURE', c.date, today);
  if (daysBetween(c.date, today) > r.maxAgeDays) {
    block('STALE', c.date, addDays(today, -r.maxAgeDays));
  }

  if (c.distanceM < r.minDistanceM) block('TOO_SHORT', c.distanceM, r.minDistanceM);

  // Hết sức: RPE ≥ 9, HOẶC nhịp tim TB nửa sau ≥ 90% HRmax đo được.
  const rpeOk = c.rpe !== undefined && c.rpe >= r.minRpe;
  const hrFraction =
    c.secondHalfAvgHr !== undefined && c.measuredHrMax !== undefined && c.measuredHrMax > 0
      ? c.secondHalfAvgHr / c.measuredHrMax
      : undefined;
  const hrOk = hrFraction !== undefined && hrFraction >= r.minSecondHalfHrFraction;
  const confirmedWithoutEvidence =
    c.rpe === undefined && hrFraction === undefined && c.effortConfirmedByPenn === true;
  if (!rpeOk && !hrOk && !confirmedWithoutEvidence) {
    // Evidence cùng đơn vị (spec §11.4): có RPE thì so RPE, chỉ có HR thì so tỉ lệ HR.
    if (c.rpe === undefined && hrFraction !== undefined) {
      block('NOT_MAX_EFFORT', hrFraction, r.minSecondHalfHrFraction);
    } else {
      block('NOT_MAX_EFFORT', c.rpe ?? null, r.minRpe);
    }
  }

  // Leo dốc: < 30 m cho mỗi 5 km.
  if (c.elevationGainM === undefined) {
    block('HILLY', null, r.maxGainPer5kmM);
  } else {
    const gainPer5km = (c.elevationGainM * 5000) / c.distanceM;
    if (gainPer5km >= r.maxGainPer5kmM) block('HILLY', gainPer5km, r.maxGainPer5kmM);
  }

  // GPS ổn định, hoặc quãng đường đã đo chuẩn.
  if (c.gpsStable !== true && c.distanceCertified !== true) {
    block('GPS_UNRELIABLE', c.gpsStable ?? null, null);
  }

  // Nhiệt ≤ 28°C; nóng hơn vẫn dùng được (thời gian thật, không hiệu chỉnh) nhưng gắn cờ;
  // trên 32°C thì chặn.
  if (c.temperatureC === undefined) warn('TEMPERATURE_UNKNOWN', null, r.maxTemperatureC);
  else if (c.temperatureC > r.maxUsableTemperatureC) {
    // Quá nóng (quy tắc app, spec §2.2): mốc kém đại diện cho sức thật, không dùng làm mốc.
    block('TOO_HOT', c.temperatureC, r.maxUsableTemperatureC);
  } else if (c.temperatureC > r.maxTemperatureC) warn('HOT', c.temperatureC, r.maxTemperatureC);

  if (c.sleepHoursNightBefore === undefined || c.sleepHoursNightBefore < r.minSleepHours) {
    warn('SHORT_SLEEP', c.sleepHoursNightBefore ?? null, r.minSleepHours);
  }
  if (c.legGymWithin48h !== false) warn('LEG_GYM_48H', c.legGymWithin48h ?? null, null);

  return { usable: flags.every((f) => f.severity !== 'block'), flags };
}
