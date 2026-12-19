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
export {
  HALF_MARATHON_M,
  isStandardDistance,
  MARATHON_M,
  STANDARD_DISTANCES_M,
  type StandardDistanceM,
} from './distances';
export { ENGINE_VERSION } from './engine-version';
export {
  computeGoal,
  GOAL_RULES,
  paceSPerKm,
  progressCapFraction,
  type EvidenceLevel,
  type GoalBreakdown,
  type GoalCondition,
  type GoalError,
  type GoalInput,
  type GoalLevel,
  type GoalMode,
  type GoalNoteCode,
  type GoalSourceId,
  type GoalStep,
  type GoalStepCode,
  type GoalTier,
} from './goal/goal';
export { addDays, daysBetween } from './local-date';
export {
  assessCrazyBenchmark,
  generateCrazyPlan,
  MIN_CRAZY_DAYS,
  type CrazyPlan,
  type CrazyPlanError,
} from './plan/generate-crazy-plan';
export { distanceRules, STANDARD_PLAN_RULES } from './plan/plan-calendar';
export {
  generateStandardPlan,
  type StandardPlan,
  type StandardPlanError,
  type StandardPlanWeek,
} from './plan/generate-standard-plan';
export {
  averageWeeklyKm,
  prepareStandardPlan,
  trainingWeek,
  weekdayIndex,
  type PlanPreparationError,
  type StandardPlanPreparation,
  type TrainingWeek,
} from './plan/standard-plan';
export {
  BASIC_MODE_WAIVED,
  evaluatePlanReadiness,
  selectHrReference,
  selfHistoryInputs,
  type PaceBasis,
  type PlanMode,
  type ReadinessClock,
} from './profile/readiness';
export {
  isApprovable,
  isHardWorkout,
  validatePlan,
  type PlanReadiness,
  type PlanUnderCheck,
} from './validate/validate-plan';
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
export { ACTIVITY_SPLIT_RULES, buildActivityDetail } from './activity/activity-detail';
export { buildRoute, ROUTE_THUMBNAIL_POINTS, ROUTE_TRIM_M, thinRoute } from './activity/route';
export { analyzeActivity, paceHistoryFrom } from './activity/analysis';
export { compareWorkout, deriveWorkoutCriteria, matchWorkout } from './activity/workout-comparison';
export { buildImportedPlan, type ImportError } from './plan/build-imported-plan';
export { importedPlanWarnings } from './plan/import-warnings';
export {
  compactSteps,
  planRevision,
  weekRescheduleDays,
  workoutEditDates,
  isScheduledDay,
  workoutInstruction,
  workoutSeqs,
  type WorkoutEditError,
} from './plan/edit-plan';
export {
  healthTrends,
  INSIGHT_RULES,
  loadTrend,
  planReview,
  PREDICTION_DISTANCES_M,
  racePredictions,
  type CriterionStatus,
  type HealthDay,
  type HealthTrends,
  type LoadTrend,
  type MetricTrend,
  type PlanReview,
  type PredictionBenchmark,
  type PurposeReview,
  type RacePrediction,
  type ReviewRun,
  type ReviewWorkout,
  type RunDay,
  type WindowMean,
} from './insights/insights';
export {
  CHECKIN_RULES,
  detectPainStreak,
  easyReplacement,
  pickHardWorkout,
  shoeWear,
  type PainStreak,
  type RunPain,
} from './checkin/checkin';
export {
  todayOverview,
  type TodayOverview,
  type TodaySignal,
  type TodayWeekDay,
  type TodayWorkout,
} from './insights/today';
export {
  numbersInText,
  reviewCatalog,
  verifyClaim,
  verifyClaims,
  type CatalogMetric,
  type Claim,
  type ClaimEvidence,
  type ClaimKind,
  type ClaimVerdict,
  type MetricCatalog,
  type RejectReason,
  type ReviewFacts,
} from './insights/ai-claims';
export {
  hrvBand,
  readiness,
  READINESS_PROPOSAL_WINDOW,
  READINESS_RULES,
  type HrvStatus,
  type Readiness,
  type ReadinessLevel,
} from './insights/readiness';
export {
  readinessAdvice,
  type ReadinessAction,
  type ReadinessImpact,
  type TodayLoad,
} from './insights/readiness-advice';
export {
  EXTRA_METRIC_RULES,
  loadHeatmap,
  vo2maxTrend,
  type LoadDay,
  type LoadHeatmap,
  type LoadRun,
  type Vo2maxDay,
  type Vo2maxTrend,
} from './insights/extra-metrics';
