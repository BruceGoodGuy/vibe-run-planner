import {
  err,
  ok,
  LocalDateSchema,
  PlanPreparationInputSchema,
  type PlanPreparationSnapshot,
  type Result,
} from '@run-planner/contracts';
import {
  prepareStandardPlan,
  type PlanPreparationError,
  type StandardPlanPreparation,
} from '@run-planner/domain';

interface PlanPreparationPorts {
  readonly loadInputs: () => Promise<unknown>;
  /** Ngày lịch lấy từ Clock theo múi giờ người dùng. */
  readonly today: () => string;
}

interface PreparedPlanInputs {
  readonly snapshot: PlanPreparationSnapshot;
  readonly inputsHash: string;
  readonly preparation: StandardPlanPreparation;
}

/** Use-case nội bộ T14 để nối nguồn giả. Chưa có API hay lưu bản plan. */
export async function preparePlan({
  loadInputs,
  today,
}: PlanPreparationPorts): Promise<
  Result<PreparedPlanInputs, PlanPreparationError | { readonly code: 'INVALID_PLAN_INPUT' }>
> {
  const inputs = PlanPreparationInputSchema.safeParse(await loadInputs());
  const localDate = LocalDateSchema.safeParse(today());
  if (!inputs.success || !localDate.success) return err({ code: 'INVALID_PLAN_INPUT' });

  const snapshot = { ...inputs.data, today: localDate.data };
  const preparation = prepareStandardPlan(snapshot);
  if (!preparation.ok) return preparation;

  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const inputsHash = Array.from(hash, (value) => value.toString(16).padStart(2, '0')).join('');
  return ok({ snapshot, inputsHash, preparation: preparation.value });
}
