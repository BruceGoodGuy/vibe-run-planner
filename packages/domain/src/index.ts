// Hiệu chỉnh nhiệt (benchmark/normalize.ts, bảng El Helou) KHÔNG export: Penn quyết định
// 2026-12-08 không hiệu chỉnh nhiệt cho mốc (spec §3.3); giữ code để so với mô hình Daniels (T33).
export {
  BENCHMARK_RULES,
  checkBenchmarkValidity,
  type BenchmarkCandidate,
  type BenchmarkFlag,
  type BenchmarkValidity,
  type FlagCode,
} from './benchmark/validity';
export { ENGINE_VERSION } from './engine-version';
export { addDays } from './local-date';
export {
  timeAtVdot,
  vdotFromPerformance,
  type Performance,
  type VdotError,
  type VdotResult,
} from './vdot/vdot';
export {
  REPETITION_FASTER_THAN_INTERVAL_S,
  trainingPaces,
  type PaceRange,
  type TrainingPaceError,
  type TrainingPaces,
} from './vdot/training-paces';
export { VDOT_DISTANCES_M, VDOT_MAX, VDOT_MIN, type VdotDistanceM } from './vdot/vdot-table';
export {
  HR_ZONE_TABLES,
  hrZones,
  type HrZone,
  type HrZoneError,
  type HrZones,
} from './zones/hr-zones';
