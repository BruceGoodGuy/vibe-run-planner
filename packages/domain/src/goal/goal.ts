import { err, ok, type LocalDate, type Result } from '@run-planner/contracts';
import {
  BENCHMARK_RULES,
  checkBenchmarkValidity,
  type BenchmarkCandidate,
  type BenchmarkFlag,
} from '../benchmark/validity';
import { ENGINE_VERSION } from '../engine-version';
import { daysBetween } from '../local-date';
import { isStandardDistance, riegelTimeS } from './riegel';
import { isMarathonModelBenchmark, marathonModel1TimeS, VICKERS_MODEL_1 } from './marathon';
import { RIEGEL_EXPONENT } from './riegel-factors';

/** Crazy: race gần, chỉ còn ít tuần (T15). Standard: plan dài (T14). */
export type GoalMode = 'crazy' | 'standard';

export interface GoalInput {
  readonly benchmark: BenchmarkCandidate;
  readonly race: {
    readonly distanceM: number;
    readonly date: LocalDate;
    /** Nhiệt độ dự báo lúc xuất phát (°C); thiếu thì app không đoán. */
    readonly forecastTemperatureC?: number;
  };
  readonly mode: GoalMode;
  /** 4 tuần gần nhất (spec §1.1). Thiếu thì app không đoán (nguyên tắc 3). */
  readonly training4w?: {
    /** Km trung bình mỗi tuần (V03: trung bình 4 tuần, không phải tuần cao nhất). */
    readonly avgWeeklyKm?: number;
    readonly longestRunKm?: number;
  };
}

/** Mức bằng chứng (spec §7): nghiên cứu, còn tranh luận, quy tắc app. */
export type EvidenceLevel = 'research' | 'debated' | 'app_rule';
export type GoalSourceId = 'riegel-1981' | 'vickers-vertosick-2016' | 'app-rule';
export type GoalStepCode =
  | 'CONVERSION_RIEGEL'
  | 'CONVERSION_MARATHON_MODEL'
  | 'ENDURANCE_NOT_APPLIED'
  | 'HEAT_NOT_APPLIED'
  | 'PROGRESS';

/**
 * Một dòng tính, hiện được cho người dùng. Dòng đầu là thời gian quy đổi; các dòng sau là ± giây.
 * `inputs` giữ đúng số đã dùng để UI hiện và để so khớp nhận xét AI (spec §11.4).
 */
export interface GoalStep {
  readonly code: GoalStepCode;
  readonly deltaS: number;
  readonly inputs: Readonly<Record<string, number | string | null>>;
  readonly source: GoalSourceId;
  readonly evidence: EvidenceLevel;
}

export type GoalCondition =
  | { readonly code: 'COMPLETE_KEY_SESSIONS' }
  | { readonly code: 'COMPLETE_LONG_RUN' }
  | { readonly code: 'RACE_TEMPERATURE_AT_MOST'; readonly maxC: number }
  | { readonly code: 'HEALTHY_TAPER' };

export type GoalTier = 'safe' | 'target' | 'ambitious';

export interface GoalLevel {
  readonly tier: GoalTier;
  readonly timeS: number;
  /** Giây mỗi km, làm tròn lên. */
  readonly paceSPerKm: number;
  readonly conditions: readonly GoalCondition[];
}

export type GoalNoteCode =
  | 'RACE_FORECAST_HOT'
  | 'RACE_FORECAST_UNKNOWN'
  | 'PROGRESS_RULE_PENDING'
  /** Chạy dài nhất 4 tuần dưới 75% cự ly HM hoặc dưới 24 km cho marathon (spec §3.2). */
  | 'LONG_RUN_SHORT'
  /** Thiếu km tuần hoặc chạy dài nhất: không đánh giá được sức bền. */
  | 'TRAINING_HISTORY_UNKNOWN';

export interface GoalBreakdown {
  readonly engineVersion: number;
  readonly raceDistanceM: number;
  readonly daysToRace: number;
  /** Tổng `deltaS` của mọi dòng bằng `targetTimeS`. */
  readonly steps: readonly GoalStep[];
  readonly targetTimeS: number;
  /** Theo thứ tự An toàn, Mục tiêu, Tham vọng (thời gian giảm dần). */
  readonly levels: readonly [GoalLevel, GoalLevel, GoalLevel];
  /** Cờ `warn` của mốc (spec §2.2), để UI giải thích. */
  readonly benchmarkFlags: readonly BenchmarkFlag[];
  readonly notes: readonly GoalNoteCode[];
}

export type GoalError =
  | 'UNSUPPORTED_DISTANCE'
  | 'RACE_NOT_IN_FUTURE'
  | 'BENCHMARK_UNUSABLE'
  /** Đích marathon: mốc phải là 5K, 10K hoặc HM (cự ly có trong dữ liệu Vickers & Vertosick). */
  | 'MARATHON_BENCHMARK_DISTANCE'
  /** Đích marathon: mô hình cần km tuần, thiếu thì không đoán. */
  | 'MISSING_WEEKLY_KM';

/** Quy tắc app của T13 (Penn duyệt 2026-12-08). Đổi số là đổi quy tắc: tăng ENGINE_VERSION. */
export const GOAL_RULES = {
  /** Spec §3.4: tối đa 0,5% cho Crazy mode dưới 4 tuần. */
  crazyProgressCap: 0.005,
  crazyMaxDaysForCap: 27,
  /** An toàn = Mục tiêu × 102/100, làm tròn lên 30 s. */
  safePercent: 102,
  /** Tham vọng = Mục tiêu × 98,5/100, làm tròn xuống 30 s. */
  ambitiousPerMille: 985,
  levelRoundingS: 30,
  /** Điều kiện Tham vọng dùng ngưỡng nóng sẵn có của spec §2.2. */
  ambitiousMaxTemperatureC: BENCHMARK_RULES.maxTemperatureC,
  /** Spec §3.2: chạy dài nhất dưới 75% cự ly HM, hoặc dưới 24 km cho marathon, thì ghi chú. */
  longRunMinFractionHm: 0.75,
  longRunMinMarathonKm: 24,
} as const;

const HALF_MARATHON_M = 21097.5;
const MARATHON_M = 42195;

/** Giây mỗi km, làm tròn lên. Nhân 2 để cự ly HM (21097,5 m) thành số nguyên. */
function paceSPerKm(timeS: number, distanceM: number): number {
  return Math.ceil((timeS * 2000) / (distanceM * 2));
}

function levels(targetS: number, raceDistanceM: number): GoalBreakdown['levels'] {
  const r = GOAL_RULES;
  const step = r.levelRoundingS;
  // Số nguyên × số nguyên rồi chia một lần: không lệch dấu phẩy động khi đúng bội 30.
  const safeS = Math.ceil((targetS * r.safePercent) / (100 * step)) * step;
  const ambitiousS = Math.floor((targetS * r.ambitiousPerMille) / (1000 * step)) * step;
  const base: GoalCondition[] = [{ code: 'COMPLETE_KEY_SESSIONS' }];
  const target: GoalCondition[] =
    raceDistanceM >= HALF_MARATHON_M ? [...base, { code: 'COMPLETE_LONG_RUN' }] : base;
  const level = (tier: GoalTier, timeS: number, conditions: GoalCondition[]): GoalLevel => ({
    tier,
    timeS,
    paceSPerKm: paceSPerKm(timeS, raceDistanceM),
    conditions,
  });
  return [
    level('safe', safeS, base),
    level('target', targetS, target),
    level('ambitious', ambitiousS, [
      ...target,
      { code: 'RACE_TEMPERATURE_AT_MOST', maxC: r.ambitiousMaxTemperatureC },
      { code: 'HEALTHY_TAPER' },
    ]),
  ];
}

/**
 * Đặt mục tiêu ba mức (spec §3). Hàm thuần, `today` truyền vào.
 *
 * Thứ tự: quy đổi (Riegel k = 1,07 tới HM; Vickers & Vertosick Model 1 cho marathon; làm tròn lên
 * tới giây) → sức bền HM (không cộng, chỉ ghi chú) → nhiệt (không hiệu chỉnh, 0 s) → tiến bộ có
 * trần (làm tròn xuống tới giây). Taper không cộng thêm (spec §3.4, Penn 2026-12-08).
 */
export function computeGoal(input: GoalInput, today: LocalDate): Result<GoalBreakdown, GoalError> {
  const { benchmark, race, mode } = input;
  const forecast = race.forecastTemperatureC;
  const weeklyKm = input.training4w?.avgWeeklyKm;
  const longestKm = input.training4w?.longestRunKm;
  const fields: readonly [string, number | undefined, number, number][] = [
    ['forecastTemperatureC', forecast, -60, 60],
    ['avgWeeklyKm', weeklyKm, 0, 1000],
    ['longestRunKm', longestKm, 0, 500],
  ];
  for (const [name, x, min, max] of fields) {
    if (x !== undefined && !(Number.isFinite(x) && x >= min && x <= max)) {
      throw new RangeError(`computeGoal: ${name} không hợp lệ`);
    }
  }

  if (!isStandardDistance(benchmark.distanceM) || !isStandardDistance(race.distanceM)) {
    return err('UNSUPPORTED_DISTANCE');
  }
  const daysToRace = daysBetween(today, race.date);
  if (daysToRace <= 0) return err('RACE_NOT_IN_FUTURE');

  const validity = checkBenchmarkValidity(benchmark, today);
  if (!validity.usable) return err('BENCHMARK_UNUSABLE');

  const r = GOAL_RULES;
  const notes: GoalNoteCode[] = [];
  const steps: GoalStep[] = [];

  if (race.distanceM === MARATHON_M) {
    // Spec §3.1: Riegel quá nhanh cho marathon; dùng Model 1 (đã gồm km tuần, không cộng thêm).
    if (!isMarathonModelBenchmark(benchmark.distanceM)) return err('MARATHON_BENCHMARK_DISTANCE');
    if (weeklyKm === undefined) return err('MISSING_WEEKLY_KM');
    steps.push({
      code: 'CONVERSION_MARATHON_MODEL',
      deltaS: Math.ceil(marathonModel1TimeS(benchmark.distanceM, benchmark.timeS, weeklyKm)),
      inputs: {
        fromDistanceM: benchmark.distanceM,
        benchmarkTimeS: benchmark.timeS,
        avgWeeklyKm: weeklyKm,
        exponent: VICKERS_MODEL_1.exponent,
      },
      source: 'vickers-vertosick-2016',
      evidence: 'research',
    });
    if (longestKm === undefined) notes.push('TRAINING_HISTORY_UNKNOWN');
    else if (longestKm < r.longRunMinMarathonKm) notes.push('LONG_RUN_SHORT');
  } else {
    steps.push({
      code: 'CONVERSION_RIEGEL',
      deltaS: Math.ceil(riegelTimeS(benchmark.distanceM, benchmark.timeS, race.distanceM)),
      inputs: {
        fromDistanceM: benchmark.distanceM,
        toDistanceM: race.distanceM,
        benchmarkTimeS: benchmark.timeS,
        exponent: RIEGEL_EXPONENT,
      },
      source: 'riegel-1981',
      evidence: 'research',
    });
    if (race.distanceM === HALF_MARATHON_M) {
      // Vickers & Vertosick 2016: Riegel đã hiệu chuẩn tốt tới HM ở người chạy giải trí; chưa có
      // hệ số kiểm chứng để cộng thêm theo km tuần/chạy dài (spec §3.2, Penn 2026-12-08).
      steps.push({
        code: 'ENDURANCE_NOT_APPLIED',
        deltaS: 0,
        inputs: { avgWeeklyKm: weeklyKm ?? null, longestRunKm: longestKm ?? null },
        source: 'vickers-vertosick-2016',
        evidence: 'research',
      });
      if (weeklyKm === undefined || longestKm === undefined) notes.push('TRAINING_HISTORY_UNKNOWN');
      if (longestKm !== undefined && longestKm * 1000 < r.longRunMinFractionHm * HALF_MARATHON_M) {
        notes.push('LONG_RUN_SHORT');
      }
    }
  }
  const conversionS = steps[0]?.deltaS ?? 0;

  if (forecast === undefined) notes.push('RACE_FORECAST_UNKNOWN');
  else if (forecast > BENCHMARK_RULES.maxTemperatureC) notes.push('RACE_FORECAST_HOT');

  const capFraction =
    mode === 'crazy' && daysToRace <= r.crazyMaxDaysForCap ? r.crazyProgressCap : 0;
  if (capFraction === 0) notes.push('PROGRESS_RULE_PENDING');
  // Làm tròn xuống tới giây: không vượt trần, và mốc chậm hơn không bao giờ ra mục tiêu nhanh hơn
  // (làm tròn 5 s làm phần tiến bộ nhảy 5 s một lần, phá tính đơn điệu).
  const progressS = Math.floor(conversionS * capFraction);

  steps.push(
    {
      code: 'HEAT_NOT_APPLIED',
      deltaS: 0,
      inputs: { forecastTemperatureC: forecast ?? null },
      source: 'app-rule',
      evidence: 'app_rule',
    },
    {
      code: 'PROGRESS',
      deltaS: progressS === 0 ? 0 : -progressS,
      inputs: { capFraction, daysToRace, mode },
      source: 'app-rule',
      evidence: 'app_rule',
    },
  );
  const targetTimeS = steps.reduce((sum, s) => sum + s.deltaS, 0);

  return ok({
    engineVersion: ENGINE_VERSION,
    raceDistanceM: race.distanceM,
    daysToRace,
    steps,
    targetTimeS,
    levels: levels(targetTimeS, race.distanceM),
    benchmarkFlags: validity.flags,
    notes,
  });
}
