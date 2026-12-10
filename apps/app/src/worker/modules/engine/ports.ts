import type { LocalDate } from '@run-planner/contracts';

export interface PlanInputSource {
  loadInputs(userId: string): Promise<unknown>;
}

export interface PlanReadinessSource {
  loadReadiness(userId: string, today: LocalDate): Promise<unknown>;
}

export interface PlanCheckSources extends PlanInputSource, PlanReadinessSource {
  readonly today: () => LocalDate;
}
