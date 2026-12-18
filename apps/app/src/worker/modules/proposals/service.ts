import {
  PainProposalDiffV1Schema,
  PlanCheckSchema,
  ok,
  err,
  type PainProposalDiffV1,
  type Proposal,
  type Proposals,
  type Result,
  type WorkoutEdit,
} from '@run-planner/contracts';
import type { ProposalRow } from '@run-planner/db';

export interface ProposalsDeps {
  readonly proposals: {
    list(): Promise<ProposalRow[]>;
    get(id: string): Promise<ProposalRow | null>;
    decide(id: string, status: 'applied' | 'rejected'): Promise<boolean>;
  };
  readonly plans: {
    workoutEditor(
      planId: string,
      workoutId: string,
    ): Promise<Result<{ form: WorkoutEdit }, { code: string }>>;
    saveWorkout(
      planId: string,
      workoutId: string,
      revision: string,
      edit: WorkoutEdit,
    ): Promise<Result<{ status: string }, { code: string }>>;
  };
  /** Plan đang chạy vừa đổi: đẩy lịch mới sang intervals.icu. */
  readonly onApplied: () => void;
}

export type ProposalError =
  'not_found' | 'not_pending' | 'unsupported' | 'blocked' | 'stale' | 'internal';

type Step = WorkoutEdit['steps'][number];

function durationOf(steps: readonly Step[]): number | null {
  let total = 0;
  for (const step of steps) {
    if ('repeat' in step) {
      const inner = durationOf(step.steps);
      if (inner === null) return null;
      total += step.repeat * inner;
    } else if ('duration_s' in step) total += step.duration_s;
    else return null;
  }
  return total;
}

const summary = (edit: WorkoutEdit) => ({
  date: edit.date,
  title: edit.title,
  kind: edit.kind,
  durationS: durationOf(edit.steps),
});

function parse(row: ProposalRow) {
  let diff: PainProposalDiffV1 | null = null;
  let check = null;
  try {
    const parsedDiff = PainProposalDiffV1Schema.safeParse(JSON.parse(row.diff));
    diff = parsedDiff.success ? parsedDiff.data : null;
    const parsedCheck = PlanCheckSchema.safeParse(JSON.parse(row.validation));
    check = parsedCheck.success ? parsedCheck.data : null;
  } catch {
    // Dòng hỏng: coi như loại không đọc được, không cho duyệt.
  }
  return { diff, check };
}

/** Hộp thư đề xuất (T28, spec §0 và §7): duyệt mới áp dụng, đề xuất không qua kiểm tra thì không duyệt được. */
export function createProposalsService(deps: ProposalsDeps) {
  async function toDto(row: ProposalRow): Promise<Proposal> {
    const { diff, check } = parse(row);
    let before: Proposal['before'] = null;
    // Chỉ đề xuất đang chờ mới so với bài hiện tại; đã áp dụng thì bài hiện tại chính là "sau".
    if (diff && row.status === 'pending') {
      const editor = await deps.plans.workoutEditor(diff.planId, diff.workoutId);
      if (editor.ok) before = summary(editor.value.form);
    }
    return {
      id: row.id,
      source: row.source,
      status: row.status,
      createdAt: row.createdAt,
      decidedAt: row.decidedAt,
      kind: diff ? 'pain_skip_hard' : 'unknown',
      painLocations: diff?.locations ?? [],
      before,
      after: diff ? summary(diff.edit) : null,
      approvable: Boolean(diff && check?.approvable),
      failedRules: (check?.results ?? [])
        .filter(({ severity, status }) => severity === 'block' && status === 'fail')
        .map(({ code }) => code),
    };
  }

  async function list(): Promise<Proposals> {
    const rows = await deps.proposals.list();
    const items = await Promise.all(rows.map(toDto));
    return {
      pending: items.filter(({ status }) => status === 'pending'),
      decided: items.filter(({ status }) => status !== 'pending'),
    };
  }

  async function pending(id: string) {
    const row = await deps.proposals.get(id);
    if (!row) return err('not_found' as const);
    if (row.status !== 'pending') return err('not_pending' as const);
    return ok(row);
  }

  return {
    list,

    async approve(id: string): Promise<Result<Proposals, ProposalError>> {
      const row = await pending(id);
      if (!row.ok) return row;
      const { diff, check } = parse(row.value);
      if (!diff) return err('unsupported');
      if (!check?.approvable) return err('blocked');
      const saved = await deps.plans.saveWorkout(
        diff.planId,
        diff.workoutId,
        diff.planRevision,
        diff.edit,
      );
      if (!saved.ok) {
        const code = saved.error.code;
        if (code === 'plan_blocked') return err('blocked');
        if (['stale_revision', 'not_found', 'workout_not_found'].includes(code))
          return err('stale');
        return err('internal');
      }
      if (!(await deps.proposals.decide(id, 'applied'))) return err('not_pending');
      if (saved.value.status === 'active') deps.onApplied();
      return ok(await list());
    },

    async reject(id: string): Promise<Result<Proposals, ProposalError>> {
      const row = await pending(id);
      if (!row.ok) return row;
      if (!(await deps.proposals.decide(id, 'rejected'))) return err('not_pending');
      return ok(await list());
    },
  };
}
