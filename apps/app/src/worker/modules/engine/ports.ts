import type { LocalDate, ProfileRequiredItem } from '@run-planner/contracts';

export interface PlanInputSource {
  loadInputs(userId: string): Promise<unknown>;
}

export interface PlanReadinessSource {
  loadReadiness(userId: string, today: LocalDate): Promise<unknown>;
}

export type PlanCheckSources = PlanInputSource & {
  readonly today: () => LocalDate;
  readonly profileRevision?: string;
} & (PlanReadinessSource | { readonly requiredItems: readonly ProfileRequiredItem[] });
