export {
  HEAT_MAX_TEMPERATURE_C,
  HEAT_MIN_DISTANCE_M,
  HEAT_OBSERVED_MAX_C,
  HEAT_REFERENCES,
  HEAT_TABLES,
  type HeatGroup,
  type HeatReference,
  type HeatTable,
  type HeatTableSource,
} from './benchmark/heat-adjustment';
export {
  normalizeForHeat,
  type HeatConditions,
  type HeatError,
  type HeatNormalization,
} from './benchmark/normalize';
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
