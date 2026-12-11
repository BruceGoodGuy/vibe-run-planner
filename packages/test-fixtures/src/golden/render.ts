import { RequiredDataCodeSchema, type Result } from '@run-planner/contracts';
import {
  ENGINE_VERSION,
  generateCrazyPlan,
  generateStandardPlan,
  validatePlan,
  type PlanReadiness,
} from '@run-planner/domain';
import type { GoldenProfile } from '../index';

const ready: PlanReadiness = {
  requiredData: RequiredDataCodeSchema.options.map((code) => ({ code, status: 'ok' })),
};

function unwrap<T>(result: Result<T, unknown>, id: string): T {
  if (!result.ok) throw new Error(`${id}: ${JSON.stringify(result.error)}`);
  return result.value;
}

export function renderGolden(profile: GoldenProfile) {
  const { id } = profile;
  const input =
    profile.kind === 'crazy'
      ? { ...profile, plan: unwrap(generateCrazyPlan(profile.snapshot), id) }
      : { ...profile, plan: unwrap(generateStandardPlan(profile.snapshot), id) };
  const { plan } = input;
  const check = validatePlan(input, ready);
  const text = JSON.stringify({ engineVersion: ENGINE_VERSION, id, plan, check }, null, 2) + '\n';
  return { id, plan, check, text };
}
