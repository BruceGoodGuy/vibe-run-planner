import type { PlanPreparationSnapshot, PlanWarning } from '@run-planner/contracts';
import type { StandardPlan } from './generate-standard-plan';
import { distanceRules, STANDARD_PLAN_RULES as rules } from './plan-calendar';
import { isLongRun } from './workouts';

/** Spec §4: tuần hồi phục giảm 20–30% km. */
const RECOVERY_REDUCTION = { min: 20, max: 30 } as const;

/**
 * Hai mục Cảnh báo của spec §4 (chạy dài, tuần hồi phục). Chưa có mã V nên nằm ngoài `PlanCheck`.
 * - Tỉ lệ 30% bỏ tuần có taper theo spec. Bỏ cả tuần cụt, vì thiếu km đã chạy trước ngày bắt đầu.
 * - Tuần hồi phục so km quy đổi đủ tuần với tuần thường gần nhất trước đó (§4.1).
 */
export function importedPlanWarnings(
  plan: Pick<StandardPlan, 'weeks'>,
  { race, longRunWeekday }: Pick<PlanPreparationSnapshot, 'race' | 'longRunWeekday'>,
): PlanWarning[] {
  const warnings: PlanWarning[] = [];
  const longMaxS = (distanceRules(race.distanceM)?.longMaxMinutes ?? Infinity) * 60;
  let normalM = 0;
  for (const [weekIndex, week] of plan.weeks.entries()) {
    const taper = week.periods.some(({ phase }) => phase === 'taper');
    for (const run of week.workouts) {
      if (!isLongRun(run, longRunWeekday)) continue;
      const at = { weekIndex, date: run.date };
      if (!taper && !week.partial && run.distanceM * 100 > week.distanceM * rules.longPercent) {
        warnings.push({
          ...at,
          code: 'LONG_RUN_SHARE',
          actual: (run.distanceM * 100) / week.distanceM,
          threshold: { min: null, max: rules.longPercent },
        });
      }
      if (run.durationS > longMaxS) {
        warnings.push({
          ...at,
          code: 'LONG_RUN_DURATION',
          actual: run.durationS,
          threshold: { min: null, max: longMaxS },
        });
      }
    }
    if (!week.recovery) {
      if (!taper) normalM = week.fullWeekDistanceM;
      continue;
    }
    const keptM = week.fullWeekDistanceM * 100;
    if (
      normalM > 0 &&
      (keptM > normalM * (100 - RECOVERY_REDUCTION.min) ||
        keptM < normalM * (100 - RECOVERY_REDUCTION.max))
    ) {
      warnings.push({
        code: 'RECOVERY_REDUCTION',
        weekIndex,
        date: null,
        actual: 100 - keptM / normalM,
        threshold: RECOVERY_REDUCTION,
      });
    }
  }
  return warnings;
}
