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
}

/** Mức bằng chứng (spec §7): nghiên cứu, còn tranh luận, quy tắc app. */
export type EvidenceLevel = 'research' | 'debated' | 'app_rule';
export type GoalSourceId = 'riegel-1981' | 'app-rule';
export type GoalStepCode = 'CONVERSION_RIEGEL' | 'HEAT_NOT_APPLIED' | 'PROGRESS';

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

export type GoalNoteCode = 'RACE_FORECAST_HOT' | 'RACE_FORECAST_UNKNOWN' | 'PROGRESS_RULE_PENDING';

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
  /** Đích HM: chờ bảng hiệu chỉnh sức bền có nguồn (spec §3.2). */
  | 'ENDURANCE_MODEL_PENDING'
  /** Đích marathon: chờ hệ số nguyên văn của Vickers & Vertosick 2016 (spec §3.1). */
  | 'MARATHON_MODEL_PENDING';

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
  adjustmentRoundingS: 5,
  /** Điều kiện Tham vọng dùng ngưỡng nóng sẵn có của spec §2.2. */
  ambitiousMaxTemperatureC: BENCHMARK_RULES.maxTemperatureC,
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
 * Thứ tự: quy đổi Riegel (làm tròn lên tới giây) → nhiệt (không hiệu chỉnh, 0 s) → tiến bộ có
 * trần (làm tròn xuống 5 s để không vượt trần). Taper không cộng thêm (spec §3.4, Penn 2026-12-08).
 */
export function computeGoal(input: GoalInput, today: LocalDate): Result<GoalBreakdown, GoalError> {
  const { benchmark, race, mode } = input;
  const forecast = race.forecastTemperatureC;
  if (forecast !== undefined && !(Number.isFinite(forecast) && forecast >= -60 && forecast <= 60)) {
    throw new RangeError('computeGoal: forecastTemperatureC không hợp lệ');
  }

  if (!isStandardDistance(benchmark.distanceM) || !isStandardDistance(race.distanceM)) {
    return err('UNSUPPORTED_DISTANCE');
  }
  const daysToRace = daysBetween(today, race.date);
  if (daysToRace <= 0) return err('RACE_NOT_IN_FUTURE');

  const validity = checkBenchmarkValidity(benchmark, today);
  if (!validity.usable) return err('BENCHMARK_UNUSABLE');

  if (race.distanceM === MARATHON_M) return err('MARATHON_MODEL_PENDING');
  if (race.distanceM >= HALF_MARATHON_M) return err('ENDURANCE_MODEL_PENDING');

  const notes: GoalNoteCode[] = [];
  const conversionS = Math.ceil(riegelTimeS(benchmark.distanceM, benchmark.timeS, race.distanceM));

  if (forecast === undefined) notes.push('RACE_FORECAST_UNKNOWN');
  else if (forecast > BENCHMARK_RULES.maxTemperatureC) notes.push('RACE_FORECAST_HOT');

  const r = GOAL_RULES;
  const capFraction =
    mode === 'crazy' && daysToRace <= r.crazyMaxDaysForCap ? r.crazyProgressCap : 0;
  if (capFraction === 0) notes.push('PROGRESS_RULE_PENDING');
  const progressS =
    Math.floor((conversionS * capFraction) / r.adjustmentRoundingS) * r.adjustmentRoundingS;

  const steps: GoalStep[] = [
    {
      code: 'CONVERSION_RIEGEL',
      deltaS: conversionS,
      inputs: {
        fromDistanceM: benchmark.distanceM,
        toDistanceM: race.distanceM,
        benchmarkTimeS: benchmark.timeS,
        exponent: RIEGEL_EXPONENT,
      },
      source: 'riegel-1981',
      evidence: 'research',
    },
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
  ];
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
