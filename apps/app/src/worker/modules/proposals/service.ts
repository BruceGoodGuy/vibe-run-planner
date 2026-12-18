import {
  HrvProposalDiffV1Schema,
  PainProposalDiffV1Schema,
  PlanCheckSchema,
  ok,
  err,
  type HealthDailyRecord,
  type HrvProposalDiffV1,
  type LocalDate,
  type PainProposalDiffV1,
  type Proposal,
  type Proposals,
  type ReadinessProposalCreated,
  type RepoError,
  type Result,
  type WorkoutEdit,
} from '@run-planner/contracts';
import type { ProposalRow } from '@run-planner/db';
import {
  addDays,
  READINESS_PROPOSAL_WINDOW,
  READINESS_RULES,
  readiness,
} from '@run-planner/domain';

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
  /** Tạo đề xuất theo mức sẵn sàng (T65). */
  readonly readiness: {
    today(): LocalDate;
    health(from: LocalDate, to: LocalDate): Promise<Result<HealthDailyRecord[], RepoError>>;
    easyInsteadOfHard(window: { from: number; to: number }): Promise<
      Result<
        {
          planId: string;
          revision: string;
          workoutId: string;
          edit: WorkoutEdit;
          check: unknown;
        } | null,
        { code: string }
      >
    >;
    createIfNoPending(input: {
      source: 'readiness';
      planId: string;
      format: string;
      diff: string;
      validation: string;
      reason: string;
    }): Promise<Result<string | null, RepoError>>;
  };
}

export type ProposalError =
  'not_found' | 'not_pending' | 'unsupported' | 'blocked' | 'stale' | 'internal';

/** Lỗi khi tạo đề xuất theo mức sẵn sàng: HRV không thấp, hoặc không có bài nặng để đổi. */
export type ReadinessProposalError = 'hrv_not_low' | 'no_hard_workout' | 'internal';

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
  let diff: PainProposalDiffV1 | HrvProposalDiffV1 | null = null;
  let check = null;
  try {
    const raw: unknown = JSON.parse(row.diff);
    const pain = PainProposalDiffV1Schema.safeParse(raw);
    const hrv = pain.success ? null : HrvProposalDiffV1Schema.safeParse(raw);
    diff = pain.success ? pain.data : hrv?.success ? hrv.data : null;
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
      kind: !diff ? 'unknown' : 'locations' in diff ? 'pain_skip_hard' : 'hrv_skip_hard',
      painLocations: diff && 'locations' in diff ? diff.locations : [],
      hrv: diff && 'hrv' in diff ? diff.hrv : null,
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

  /**
   * Người dùng bấm tạo đề xuất khi HRV 7 ngày thấp (spec §5, T65): đổi bài nặng hôm nay hoặc ngày
   * mai thành chạy nhẹ. Tính lại mức sẵn sàng ở máy chủ, không tin client. Đã có đề xuất cùng loại
   * đang chờ thì không tạo thêm.
   */
  async function createFromReadiness(): Promise<
    Result<ReadinessProposalCreated, ReadinessProposalError>
  > {
    const r = deps.readiness;
    const today = r.today();
    const health = await r.health(addDays(today, -READINESS_RULES.hrvBaselineDays), today);
    if (!health.ok) return err('internal');
    const hrv = readiness(health.value, today).hrv;
    if (hrv?.status !== 'low') return err('hrv_not_low');
    const preview = await r.easyInsteadOfHard(READINESS_PROPOSAL_WINDOW);
    if (!preview.ok) return err('internal');
    if (!preview.value) return err('no_hard_workout');
    const { planId, revision, workoutId, edit, check } = preview.value;
    const diff = HrvProposalDiffV1Schema.parse({
      format: 'runplanner.proposal.hrv-skip-hard/v1',
      planId,
      planRevision: revision,
      workoutId,
      hrv: { mean7Ms: hrv.mean7Ms, lowMs: hrv.lowMs },
      edit,
    });
    const created = await r.createIfNoPending({
      source: 'readiness',
      planId,
      format: diff.format,
      diff: JSON.stringify(diff),
      validation: JSON.stringify(check),
      reason: 'hrv_low',
    });
    if (!created.ok) return err('internal');
    return ok({ id: created.value, created: created.value !== null });
  }

  return {
    list,
    createFromReadiness,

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
