import { MARATHON_M } from '../distances';
import { riegelTimeS } from './riegel';

const METERS_PER_MILE = 1609.344;

/**
 * Vickers & Vertosick 2016, Additional file 1, "Formulae for Prediction Models", Model 1 (một cuộc
 * đua ngắn hơn marathon + số dặm của tuần tập điển hình). Hệ số chép nguyên văn, đối chiếu
 * 2026-12-08. https://doi.org/10.1186/s13102-016-0052-y
 *
 *   velocity_Riegel = 42195 / (adj_time_r1 × (42195 / distance_r1)^1.07)
 *   velocity_Model1 = 0.16018617 + 0.83076202 × velocity_Riegel + 0.06423826 × (typical mileage / 10)
 *   time (phút) = (42195 / 60) / velocity_Model1
 */
export const VICKERS_MODEL_1 = {
  intercept: 0.16018617,
  riegelVelocityCoef: 0.83076202,
  per10MilesCoef: 0.06423826,
  exponent: 1.07,
} as const;

/** Cự ly đầu vào có trong dữ liệu của bài mà app cũng nhận (5 dặm, 10 dặm không phải cự ly chuẩn). */
export const MARATHON_MODEL_BENCHMARKS_M = [5000, 10000, 21097.5] as const;
export type MarathonModelBenchmarkM = (typeof MARATHON_MODEL_BENCHMARKS_M)[number];

export function isMarathonModelBenchmark(distanceM: number): distanceM is MarathonModelBenchmarkM {
  return (MARATHON_MODEL_BENCHMARKS_M as readonly number[]).includes(distanceM);
}

/**
 * Thời gian marathon dự đoán (giây, chưa làm tròn). Quy tắc app: mốc coi là đường đua "average"
 * (`adj_time = time`, cổng mốc đã loại đường dốc); "typical mileage" lấy km trung bình 4 tuần đổi
 * ra dặm.
 */
export function marathonModel1TimeS(
  benchmarkM: MarathonModelBenchmarkM,
  timeS: number,
  avgWeeklyKm: number,
): number {
  const m = VICKERS_MODEL_1;
  const riegelVelocity = MARATHON_M / riegelTimeS(benchmarkM, timeS, MARATHON_M);
  const weeklyMiles = (avgWeeklyKm * 1000) / METERS_PER_MILE;
  const velocity =
    m.intercept + m.riegelVelocityCoef * riegelVelocity + m.per10MilesCoef * (weeklyMiles / 10);
  return MARATHON_M / velocity;
}
