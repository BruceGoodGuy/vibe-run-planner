import type { LocalDate, ProfileRequiredItem } from '@run-planner/contracts';

export interface PlanInputSource {
  loadInputs(userId: string): Promise<unknown>;
}

export interface PlanReadinessSource {
  loadReadiness(userId: string, today: LocalDate): Promise<unknown>;
}

export type PlanCheckSources = PlanInputSource & {
  readonly today: () => LocalDate;
} & (PlanReadinessSource | { readonly requiredItems: readonly ProfileRequiredItem[] });
