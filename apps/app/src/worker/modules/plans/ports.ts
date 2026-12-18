import type {
  ActivePlanRef,
  PlansList,
  PlanSummary,
  Result,
  StoredPlanData,
} from '@run-planner/contracts';

export interface PlanWrite {
  readonly id: string;
  readonly kind: StoredPlanData['kind'];
  readonly name: string;
  readonly raceDate: string;
  readonly engineVersion: number;
  readonly inputsSnapshot: string;
  readonly inputsHash: string;
  readonly validation: string;
}

export interface WorkoutWrite {
  readonly localDate: string;
  readonly seq: number;
  readonly type: string;
  readonly title: string;
  readonly structure: string;
  readonly trace: string;
  readonly criteria: string;
  readonly plannedDistanceM: number;
  readonly plannedDurationS: number;
}

export interface StoredPlan {
  readonly row: Pick<PlanWrite, 'id' | 'inputsSnapshot' | 'inputsHash' | 'validation'> & {
    status: 'draft' | 'active' | 'archived';
    createdAt: string;
  };
  readonly data: StoredPlanData;
  readonly active: PlanSummary | null;
  readonly projection: string;
  /** Các bài theo ngày. `seq` là thứ tự trong lịch gốc. */
  readonly items: readonly { readonly id: string; readonly seq: number; readonly date: string }[];
}

interface ExpectedPlan {
  readonly id: string;
  readonly inputsHash: string;
  readonly snapshot: string;
  readonly stored: string;
  readonly projection: string;
  readonly sourceRevision: string;
  readonly checkedOn: string;
}

export interface PlanRepo {
  sourceRevision(checkedOn: string): Promise<string>;
  list(cursor: string | undefined): Promise<Result<PlansList, 'corrupt_row'>>;
  get(id: string): Promise<Result<StoredPlan, 'not_found' | 'corrupt_row'>>;
  save(
    row: PlanWrite,
    items: readonly WorkoutWrite[],
    sourceRevision: string,
    checkedOn: string,
  ): Promise<Result<void, 'plan_inputs_changed' | 'plan_conflict'>>;
  remove(
    id: string,
    today: string,
  ): Promise<Result<void, 'not_found' | 'plan_active' | 'plan_pushing'>>;
  cancel(id: string): Promise<Result<void, 'not_found' | 'plan_conflict'>>;
  update(input: {
    readonly expected: ExpectedPlan & { readonly status: 'draft' | 'active' };
    readonly row: Pick<PlanWrite, 'inputsSnapshot' | 'inputsHash' | 'validation'>;
    readonly items: readonly WorkoutWrite[];
  }): Promise<boolean>;
  activate(
    input: ExpectedPlan & { readonly expectedActive: ActivePlanRef | null },
  ): Promise<boolean>;
}
