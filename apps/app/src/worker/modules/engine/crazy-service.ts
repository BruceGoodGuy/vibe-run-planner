import {
  CrazyPlanSnapshotSchema,
  CrazyPreviewResponseSchema,
  PlanPreparationInputSchema,
  RequiredDataItemSchema,
  err,
  ok,
  type CrazyPreviewRequest,
  type CrazyPreviewResponse,
  type CrazyTooLong,
  type Result,
} from '@run-planner/contracts';
import {
  BENCHMARK_RULES,
  GOAL_RULES,
  MIN_CRAZY_DAYS,
  STANDARD_PLAN_RULES,
  assessCrazyBenchmark,
  daysBetween,
  distanceRules,
  generateCrazyPlan,
  validatePlan,
  type CrazyPlanError,
} from '@run-planner/domain';
import type { PlanCheckSources } from './ports';

type PreviewError =
  | 'plan_inputs_unavailable'
  | 'plan_generation_failed'
  | 'race_not_in_future'
  | 'unsupported_distance'
  | 'long_run_day_unavailable'
  | 'missing_hr_reference'
  | 'no_available_training_day'
  | CrazyTooLong;

const generationErrors: Partial<Record<CrazyPlanError['code'], PreviewError>> = {
  RACE_NOT_IN_FUTURE: 'race_not_in_future',
  MISSING_HR_REFERENCE: 'missing_hr_reference',
  NO_AVAILABLE_TRAINING_DAY: 'no_available_training_day',
};

export async function previewCrazyPlan(
  userId: string,
  choices: CrazyPreviewRequest,
  sources: PlanCheckSources | null,
): Promise<Result<CrazyPreviewResponse, PreviewError>> {
  if (!sources) return err('plan_inputs_unavailable');
  const inputs = PlanPreparationInputSchema.safeParse(await sources.loadInputs(userId));
  if (!inputs.success) return err('plan_inputs_unavailable');
  const { date, distanceM } = choices.race;
  const distance = distanceRules(distanceM);
  if (!distance) return err('unsupported_distance');
  const snapshot = CrazyPlanSnapshotSchema.safeParse({
    ...inputs.data,
    race: {
      ...choices.race,
      forecastTemperatureC:
        date === inputs.data.race.date ? inputs.data.race.forecastTemperatureC : undefined,
    },
    today: sources.today(),
    benchmarkChoice: choices.benchmarkChoice ?? 'reuse',
    longRunWeekday: choices.longRunWeekday ?? inputs.data.longRunWeekday,
  });
  if (!snapshot.success) return err('plan_inputs_unavailable');
  const benchmark = assessCrazyBenchmark(snapshot.data);
  const input = {
    ...snapshot.data,
    benchmarkChoice: choices.benchmarkChoice ?? benchmark.recommendedChoice ?? 'reuse',
  };
  if (
    choices.longRunWeekday !== undefined &&
    !input.availability.some(({ weekday }) => weekday === choices.longRunWeekday)
  ) {
    return err('long_run_day_unavailable');
  }
  const daysToRace = daysBetween(input.today, date);
  const limits = {
    crazyMinDays: MIN_CRAZY_DAYS,
    standardMinDays: distance.minimumWeeks * 7,
    marathonMinLongRunKm: GOAL_RULES.longRunMinMarathonKm,
  };
  const plan = generateCrazyPlan(input);
  if (!plan.ok) {
    if (plan.error.code === 'CRAZY_TOO_LONG') {
      return err({
        error: { code: plan.error.code, message: 'Còn đủ thời gian để lập plan thường.' },
        branch: plan.error.branch,
        suggestion: plan.error.suggestion,
        daysToRace,
        limits,
      });
    }
    return err(generationErrors[plan.error.code] ?? 'plan_generation_failed');
  }

  const readiness = RequiredDataItemSchema.array()
    .nullable()
    .safeParse(await sources.loadReadiness(userId, input.today));
  if (!readiness.success) return err('plan_inputs_unavailable');
  const candidate = input.benchmark;
  const preview = CrazyPreviewResponseSchema.safeParse({
    plan: plan.value,
    check: validatePlan(
      { kind: 'crazy', plan: plan.value, snapshot: input },
      { requiredData: readiness.data },
    ),
    setup: {
      today: input.today,
      limits,
      longestRunKm: input.longestRunKm,
      benchmark: candidate
        ? {
            date: candidate.date,
            distanceM: candidate.distanceM,
            timeS: candidate.timeS,
            temperatureC: candidate.temperatureC,
            usable: benchmark.vdot !== null,
          }
        : null,
      benchmarkChoice: input.benchmarkChoice,
      availableWeekdays: input.availability.map(({ weekday }) => weekday),
      longRunWeekday: input.longRunWeekday,
      testRules: {
        shortTestBelowKm: STANDARD_PLAN_RULES.benchmarkShortBelowKm,
        minSleepHours: BENCHMARK_RULES.minSleepHours,
        legGymGapHours: STANDARD_PLAN_RULES.heavyGapDays * 24,
        maxTemperatureC: BENCHMARK_RULES.maxTemperatureC,
        maxUsableTemperatureC: BENCHMARK_RULES.maxUsableTemperatureC,
        maxGainPer5kmM: BENCHMARK_RULES.maxGainPer5kmM,
      },
    },
  });
  return preview.success ? ok(preview.data) : err('plan_generation_failed');
}
