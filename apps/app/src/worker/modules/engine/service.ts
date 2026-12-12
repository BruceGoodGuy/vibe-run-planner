import {
  err,
  ok,
  LocalDateSchema,
  PlanCheckDraftSchema,
  PlanPreparationInputSchema,
  RequiredDataItemSchema,
  type PlanCheckDraft,
  type PlanPreparationSnapshot,
  type LocalDate,
  type Result,
} from '@run-planner/contracts';
import {
  daysBetween,
  generateStandardPlan,
  prepareStandardPlan,
  validatePlan,
  type PlanPreparationError,
  type StandardPlan,
  type StandardPlanError,
  type StandardPlanPreparation,
} from '@run-planner/domain';
import type { PlanCheckSources } from './ports';

interface PlanPreparationPorts {
  readonly loadInputs: () => Promise<unknown>;
  /** Ngày lịch lấy từ Clock theo múi giờ người dùng. */
  readonly today: () => string;
}

interface SnapshotWithHash {
  readonly snapshot: PlanPreparationSnapshot;
  readonly inputsHash: string;
}

interface PreparedPlanInputs extends SnapshotWithHash {
  readonly preparation: StandardPlanPreparation;
}

type SnapshotError = { readonly code: 'INVALID_PLAN_INPUT' };

/** JSON chuẩn hoá của dữ liệu đã parse. Giữ thứ tự mảng, sắp key ở mọi cấp. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalJson(item ?? null)).join(',') + ']';
  }
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    const entries = Object.keys(object)
      .sort()
      .filter((key) => object[key] !== undefined)
      .map((key) => JSON.stringify(key) + ':' + canonicalJson(object[key]));
    return '{' + entries.join(',') + '}';
  }
  return JSON.stringify(value);
}

async function loadSnapshot({
  loadInputs,
  today,
}: PlanPreparationPorts): Promise<Result<PlanPreparationSnapshot, SnapshotError>> {
  const inputs = PlanPreparationInputSchema.safeParse(await loadInputs());
  const localDate = LocalDateSchema.safeParse(today());
  if (!inputs.success || !localDate.success) return err({ code: 'INVALID_PLAN_INPUT' });

  return ok({ ...inputs.data, today: localDate.data });
}

export async function hashPlanJson(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (value) => value.toString(16).padStart(2, '0')).join('');
}

export function planReviewRevision(
  snapshot: unknown,
  plan: unknown,
  check: unknown,
  profileRevision?: string,
) {
  return hashPlanJson({ snapshot, plan, check, profileRevision });
}

// Giới hạn tài nguyên Worker và kích thước lịch lưu ở D1.
export const MAX_STANDARD_PLAN_DAYS = 366;

export function standardPlanTooFar(today: LocalDate, raceDate: LocalDate) {
  return daysBetween(today, raceDate) > MAX_STANDARD_PLAN_DAYS;
}

async function withHash(snapshot: PlanPreparationSnapshot): Promise<SnapshotWithHash> {
  return { snapshot, inputsHash: await hashPlanJson(snapshot) };
}

/** Use-case nội bộ cho bước xem trước dữ liệu chuẩn bị. */
export async function preparePlan(
  ports: PlanPreparationPorts,
): Promise<Result<PreparedPlanInputs, PlanPreparationError | SnapshotError>> {
  const snapshot = await loadSnapshot(ports);
  if (!snapshot.ok) return snapshot;
  const preparation = prepareStandardPlan(snapshot.value);
  if (!preparation.ok) return preparation;
  return ok({ ...(await withHash(snapshot.value)), preparation: preparation.value });
}

/** Sinh bản nháp từ dữ liệu đã kiểm, kèm snapshot và SHA-256 để tái lập. */
export async function generatePlan(
  ports: PlanPreparationPorts,
): Promise<
  Result<SnapshotWithHash & { readonly plan: StandardPlan }, StandardPlanError | SnapshotError>
> {
  const snapshot = await loadSnapshot(ports);
  if (!snapshot.ok) return snapshot;
  const plan = generateStandardPlan(snapshot.value);
  if (!plan.ok) return plan;
  return ok({ ...(await withHash(snapshot.value)), plan: plan.value });
}

export async function checkPlanDraft(
  userId: string,
  sources: PlanCheckSources | null,
): Promise<Result<PlanCheckDraft, 'plan_inputs_unavailable' | 'plan_generation_failed'>> {
  if (!sources) return err('plan_inputs_unavailable');
  const snapshot = await loadSnapshot({
    loadInputs: () => sources.loadInputs(userId),
    today: sources.today,
  });
  if (!snapshot.ok) return err('plan_inputs_unavailable');
  if (standardPlanTooFar(snapshot.value.today, snapshot.value.race.date))
    return err('plan_generation_failed');

  const readiness = await readValidationReadiness(sources, userId, snapshot.value.today);
  if (!readiness.ok) return readiness;
  const plan = generateStandardPlan(snapshot.value);
  if (!plan.ok) return err('plan_generation_failed');

  const draft = PlanCheckDraftSchema.safeParse({
    check: validatePlan(
      { kind: 'standard', plan: plan.value, snapshot: snapshot.value },
      readiness.value,
    ),
    plan: {
      distanceM: plan.value.race.distanceM,
      daysToRace: daysBetween(snapshot.value.today, plan.value.race.date),
    },
  });
  return draft.success ? ok(draft.data) : err('plan_generation_failed');
}

export async function readValidationReadiness(
  sources: PlanCheckSources,
  userId: string,
  today: LocalDate,
) {
  if ('requiredItems' in sources) return ok({ requiredItems: sources.requiredItems });
  const data = RequiredDataItemSchema.array()
    .nullable()
    .safeParse(await sources.loadReadiness(userId, today));
  return data.success ? ok({ requiredData: data.data }) : err('plan_inputs_unavailable' as const);
}
