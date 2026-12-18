import {
  CrazyPlanSnapshotSchema,
  CrazyPreviewResponseSchema,
  PlanPreparationInputSchema,
  err,
  ok,
  type CrazyPreviewRequest,
  type CrazyPlanSnapshot,
  type PlanPreparationInput,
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
import { planReviewRevision, readValidationReadiness } from './service';

type PreviewError =
  | 'plan_inputs_unavailable'
  | 'plan_generation_failed'
  | 'race_not_in_future'
  | 'unsupported_distance'
  | 'long_run_day_unavailable'
  | 'missing_hr_reference'
  | 'no_available_training_day'
  | 'crazy_needs_advanced'
  | CrazyTooLong;

const generationErrors: Partial<Record<CrazyPlanError['code'], PreviewError>> = {
  RACE_NOT_IN_FUTURE: 'race_not_in_future',
  MISSING_HR_REFERENCE: 'missing_hr_reference',
  NO_AVAILABLE_TRAINING_DAY: 'no_available_training_day',
};

export function prepareCrazySnapshot(
  inputs: PlanPreparationInput,
  choices: CrazyPreviewRequest,
  today: string,
): Result<CrazyPlanSnapshot, 'plan_inputs_unavailable' | 'long_run_day_unavailable'> {
  const { date } = choices.race;
  const snapshot = CrazyPlanSnapshotSchema.safeParse({
    ...inputs,
    race: {
      ...choices.race,
      forecastTemperatureC:
        date === inputs.race.date ? inputs.race.forecastTemperatureC : undefined,
    },
    today,
    benchmarkChoice: choices.benchmarkChoice ?? 'reuse',
    longRunWeekday: choices.longRunWeekday ?? inputs.longRunWeekday,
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
  return ok(input);
}

export async function previewCrazyPlan(
  userId: string,
  choices: CrazyPreviewRequest,
  sources: PlanCheckSources | null,
): Promise<Result<CrazyPreviewResponse & { revision: string }, PreviewError>> {
  if (!sources) return err('plan_inputs_unavailable');
  const inputs = PlanPreparationInputSchema.safeParse(await sources.loadInputs(userId));
  if (!inputs.success) return err('plan_inputs_unavailable');
  // Chế độ Cơ bản không có Crazy mode (T59, spec §1.3).
  if (inputs.data.planMode === 'basic') return err('crazy_needs_advanced');
  const { date, distanceM } = choices.race;
  const distance = distanceRules(distanceM);
  if (!distance) return err('unsupported_distance');
  const prepared = prepareCrazySnapshot(inputs.data, choices, sources.today());
  if (!prepared.ok) return prepared;
  const input = prepared.value;
  const benchmark = assessCrazyBenchmark(input);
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

  const readiness = await readValidationReadiness(sources, userId, input.today);
  if (!readiness.ok) return readiness;
  const candidate = input.benchmark;
  const check = validatePlan({ kind: 'crazy', plan: plan.value, snapshot: input }, readiness.value);
  const preview = CrazyPreviewResponseSchema.safeParse({
    plan: plan.value,
    check,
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
  if (!preview.success) return err('plan_generation_failed');
  return ok({
    ...preview.data,
    revision: await planReviewRevision(input, plan.value, check, sources.profileRevision),
  });
}
