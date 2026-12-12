import {
  err,
  GOAL_INPUT_LIMITS,
  ok,
  RACE_HEAT_FORECAST_RANGE_C,
  type GoalBreakdown,
  type GoalCondition,
  type GoalLevel,
  type GoalMode,
  type GoalNoteCode,
  type GoalProgressSuppressionReason,
  type GoalStep,
  type GoalTier,
  type LocalDate,
  type Result,
} from '@run-planner/contracts';
import {
  BENCHMARK_RULES,
  checkBenchmarkValidity,
  type BenchmarkCandidate,
} from '../benchmark/validity';
import { HALF_MARATHON_M, isStandardDistance, MARATHON_M } from '../distances';
import { ENGINE_VERSION } from '../engine-version';
import { daysBetween } from '../local-date';
import { isMarathonModelBenchmark, marathonModel1TimeS, VICKERS_MODEL_1 } from './marathon';
import { RIEGEL_EXPONENT, riegelTimeS } from './riegel';

// Kiểu đầu ra khai báo một lần ở contracts (GoalBreakdownSchema); domain dùng lại.
export type {
  EvidenceLevel,
  GoalBreakdown,
  GoalCondition,
  GoalLevel,
  GoalMode,
  GoalNoteCode,
  GoalSourceId,
  GoalStep,
  GoalStepCode,
  GoalTier,
} from '@run-planner/contracts';

export interface GoalInput {
  readonly benchmark: BenchmarkCandidate;
  readonly race: {
    readonly distanceM: number;
    readonly date: LocalDate;
    /** Nhiệt độ dự báo lúc xuất phát (°C); thiếu thì app không đoán. */
    readonly forecastTemperatureC?: number;
  };
  readonly mode: GoalMode;
  /** Crazy chỉ còn taper hoặc dùng mốc thiếu ngủ/gym chân (§3.4), hoặc plan import. */
  readonly progressSuppressionReason?: GoalProgressSuppressionReason;
  /** 4 tuần gần nhất (spec §1.1). Thiếu thì app không đoán (nguyên tắc 3). */
  readonly training4w?: {
    /** Km trung bình mỗi tuần (V03: trung bình 4 tuần, không phải tuần cao nhất). */
    readonly avgWeeklyKm?: number;
    readonly longestRunKm?: number;
  };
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
  standardProgressPerQualityWeek: 0.005,
  standardProgressCap: 0.02,
  /** An toàn = Mục tiêu × 102/100, làm tròn lên 30 s. */
  safePercent: 102,
  /** Tham vọng = Mục tiêu × 98,5/100, làm tròn xuống 30 s. */
  ambitiousPerMille: 985,
  levelRoundingS: 30,
  /** Spec §3.2: chạy dài nhất dưới 75% cự ly HM, hoặc dưới 24 km cho marathon, thì ghi chú. */
  longRunMinFractionHm: 0.75,
  longRunMinMarathonKm: 24,
  /** T33, spec §3.5. Cự ly đã đối chiếu và hệ số suy ra từ VDOT O2. */
  heatForecastDistancesM: [5000, 10000, HALF_MARATHON_M] as readonly number[],
  heatForecastDivisor: 360,
} as const;

function forecastHeatStep(
  { distanceM, forecastTemperatureC }: GoalInput['race'],
  baseTimeS: number,
  notes: GoalNoteCode[],
): GoalStep {
  const { min, max } = RACE_HEAT_FORECAST_RANGE_C;
  if (
    forecastTemperatureC !== undefined &&
    forecastTemperatureC >= min &&
    GOAL_RULES.heatForecastDistancesM.includes(distanceM)
  ) {
    if (forecastTemperatureC > max) notes.push('RACE_HEAT_OUTSIDE_MODEL');
    const appliedTemperatureC = Math.min(forecastTemperatureC, max);
    return {
      code: 'HEAT_FORECAST',
      deltaS: Math.round(
        (baseTimeS * (appliedTemperatureC - min)) / GOAL_RULES.heatForecastDivisor,
      ),
      inputs: { forecastTemperatureC, baseTimeS },
      source: 'vdot-o2',
      evidence: 'app_rule',
    };
  }

  if (forecastTemperatureC !== undefined && forecastTemperatureC > min) {
    notes.push('RACE_HEAT_OUTSIDE_MODEL');
  }
  return {
    code: 'HEAT_NOT_APPLIED',
    deltaS: 0,
    inputs: { forecastTemperatureC: forecastTemperatureC ?? null },
    source: 'app-rule',
    evidence: 'app_rule',
  };
}

/** Giây mỗi km, làm tròn lên (spec §3.1). Nhân 2 để cự ly HM (21097,5 m) thành số nguyên. */
export function paceSPerKm(timeS: number, distanceM: number): number {
  return Math.ceil((timeS * 2000) / (distanceM * 2));
}

/**
 * Trần phần tiến bộ (spec §3.4). Plan thường truyền số tuần chất lượng đã xếp.
 */
export function progressCapFraction(mode: GoalMode, daysToRace: number, qualityWeeks = 0): number {
  if (mode === 'standard') {
    if (!Number.isSafeInteger(qualityWeeks) || qualityWeeks < 0) {
      throw new RangeError('progressCapFraction: số tuần chất lượng không hợp lệ');
    }
    return Math.min(
      GOAL_RULES.standardProgressCap,
      qualityWeeks * GOAL_RULES.standardProgressPerQualityWeek,
    );
  }
  return mode === 'crazy' && daysToRace <= GOAL_RULES.crazyMaxDaysForCap
    ? GOAL_RULES.crazyProgressCap
    : 0;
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
    level('ambitious', ambitiousS, [...target, { code: 'HEALTHY_TAPER' }]),
  ];
}

/** Số hỏng là lỗi lập trình: lớp ngoài phải parse bằng `GoalInputSchema` (cùng giới hạn). */
function assertValidInput(input: GoalInput): void {
  const values = {
    forecastTemperatureC: input.race.forecastTemperatureC,
    avgWeeklyKm: input.training4w?.avgWeeklyKm,
    longestRunKm: input.training4w?.longestRunKm,
  };
  for (const name of Object.keys(GOAL_INPUT_LIMITS) as (keyof typeof GOAL_INPUT_LIMITS)[]) {
    const x = values[name];
    const { min, max } = GOAL_INPUT_LIMITS[name];
    // Thông điệp chỉ nêu tên trường, không nhúng giá trị (dữ liệu sức khoẻ có thể lọt vào log).
    if (x !== undefined && !(Number.isFinite(x) && x >= min && x <= max)) {
      throw new RangeError(`computeGoal: ${name} không hợp lệ`);
    }
  }
}

/** Dòng quy đổi đầu tiên và ghi chú sức bền (spec §3.1, §3.2). */
function conversionSteps(input: GoalInput, notes: GoalNoteCode[]): Result<GoalStep[], GoalError> {
  const { benchmark, race } = input;
  const weeklyKm = input.training4w?.avgWeeklyKm;
  const longestKm = input.training4w?.longestRunKm;
  const r = GOAL_RULES;

  if (race.distanceM === MARATHON_M) {
    // Riegel quá nhanh cho marathon; Model 1 đã gồm km tuần nên không cộng gì thêm.
    if (!isMarathonModelBenchmark(benchmark.distanceM)) return err('MARATHON_BENCHMARK_DISTANCE');
    if (weeklyKm === undefined) return err('MISSING_WEEKLY_KM');
    if (longestKm === undefined) notes.push('TRAINING_HISTORY_UNKNOWN');
    else if (longestKm < r.longRunMinMarathonKm) notes.push('LONG_RUN_SHORT');
    return ok([
      {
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
      },
    ]);
  }

  if (!isStandardDistance(benchmark.distanceM) || !isStandardDistance(race.distanceM)) {
    return err('UNSUPPORTED_DISTANCE');
  }
  const steps: GoalStep[] = [
    {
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
    },
  ];
  if (race.distanceM === HALF_MARATHON_M) {
    // Không có bằng chứng cần cộng thêm trên Riegel ở HM (Vickers & Vertosick 2016); quyết định
    // không cộng là quy tắc app (spec §3.2, Penn 2026-12-08).
    steps.push({
      code: 'ENDURANCE_NOT_APPLIED',
      deltaS: 0,
      inputs: { avgWeeklyKm: weeklyKm ?? null, longestRunKm: longestKm ?? null },
      source: 'vickers-vertosick-2016',
      evidence: 'app_rule',
    });
    if (weeklyKm === undefined || longestKm === undefined) notes.push('TRAINING_HISTORY_UNKNOWN');
    if (longestKm !== undefined && longestKm * 1000 < r.longRunMinFractionHm * HALF_MARATHON_M) {
      notes.push('LONG_RUN_SHORT');
    }
  }
  return ok(steps);
}

/**
 * Đặt mục tiêu ba mức (spec §3). Hàm thuần.
 *
 * `today` là ngày lịch theo múi giờ của **chính người dùng** (bên gọi tính; app sẽ có nhiều người
 * ở nhiều múi giờ, không cố định một múi).
 *
 * Thứ tự: quy đổi (Riegel k = 1,07 tới HM; Vickers & Vertosick Model 1 cho marathon; làm tròn lên
 * tới giây) → sức bền HM (không cộng, chỉ ghi chú) → dự báo nhiệt ngày đua → tiến bộ có
 * trần (làm tròn xuống tới giây). Taper không cộng thêm (spec §3.4, Penn 2026-12-08).
 */
export function computeGoal(
  input: GoalInput,
  today: LocalDate,
  qualityWeeks?: number,
): Result<GoalBreakdown, GoalError> {
  assertValidInput(input);
  const { benchmark, race, mode } = input;
  const forecast = race.forecastTemperatureC;

  if (!isStandardDistance(benchmark.distanceM) || !isStandardDistance(race.distanceM)) {
    return err('UNSUPPORTED_DISTANCE');
  }
  const daysToRace = daysBetween(today, race.date);
  if (daysToRace <= 0) return err('RACE_NOT_IN_FUTURE');

  const validity = checkBenchmarkValidity(benchmark, today);
  if (!validity.usable) return err('BENCHMARK_UNUSABLE');

  const notes: GoalNoteCode[] = [];
  const converted = conversionSteps(input, notes);
  if (!converted.ok) return converted;
  const steps = converted.value;
  const conversionS = steps[0]?.deltaS ?? 0;

  if (forecast === undefined) notes.push('RACE_FORECAST_UNKNOWN');
  else if (forecast > BENCHMARK_RULES.maxTemperatureC) notes.push('RACE_FORECAST_HOT');
  const heat = forecastHeatStep(race, conversionS, notes);

  const cap = progressCapFraction(mode, daysToRace, qualityWeeks);
  if (cap === 0 && qualityWeeks === undefined) notes.push('PROGRESS_RULE_PENDING');
  const reason = input.progressSuppressionReason;
  const suppressionReason =
    mode === 'crazy' || reason === 'PROGRESS_SUPPRESSED_IMPORTED_PLAN' ? reason : undefined;
  const capFraction = suppressionReason ? 0 : cap;
  // Làm tròn xuống tới giây: không vượt trần, và mốc chậm hơn không bao giờ ra mục tiêu nhanh hơn
  // (làm tròn 5 s làm phần tiến bộ nhảy 5 s một lần, phá tính đơn điệu).
  const progressS = Math.floor(conversionS * capFraction);

  steps.push(heat, {
    code: 'PROGRESS',
    deltaS: progressS === 0 ? 0 : -progressS,
    inputs: {
      capFraction,
      daysToRace,
      mode,
      ...(qualityWeeks === undefined ? {} : { qualityWeeks }),
      ...(suppressionReason ? { suppressionReason } : {}),
    },
    source: 'app-rule',
    evidence: 'app_rule',
  });
  const targetTimeS = steps.reduce((sum, s) => sum + s.deltaS, 0);

  return ok({
    engineVersion: ENGINE_VERSION,
    raceDistanceM: race.distanceM,
    daysToRace,
    steps,
    targetTimeS,
    levels: levels(targetTimeS, race.distanceM),
    benchmarkFlags: validity.flags.map((f) => ({ ...f })),
    notes,
  });
}
