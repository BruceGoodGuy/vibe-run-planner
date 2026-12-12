import {
  CrazyPlanSnapshotSchema,
  ImportedPlanSnapshotSchema,
  LocalDateSchema,
  PlanPreparationSnapshotSchema,
  PlanPreviewSchema,
  err,
  ok,
  type ActivePlanRef,
  type LocalDate,
  type PlanCheck,
  type PlanDetail,
  type PlanImportIssue,
  type PlanImportV1,
  type PlanPreview,
  type PlanPreviewRequest,
  type PlansList,
  type PlanWorkout,
  type ProfileRequiredItem,
  type Result,
  type SavePlanRequest,
  type StoredPlanData,
} from '@run-planner/contracts';
import {
  buildImportedPlan,
  generateCrazyPlan,
  generateStandardPlan,
  importedPlanWarnings,
  validatePlan,
  type PlanUnderCheck,
} from '@run-planner/domain';
import {
  canonicalJson,
  hashPlanJson,
  MAX_STANDARD_PLAN_DAYS,
  planReviewRevision,
  prepareCrazySnapshot,
  standardPlanTooFar,
} from '../engine';
import type { ProfileService } from '../profile';
import { importMessages } from './import-body';
import type { PlanRepo, StoredPlan, WorkoutWrite } from './ports';

type Profile = Awaited<ReturnType<ProfileService['inspect']>>;
type PlanSource = PlanPreviewRequest | { kind: 'import'; document: PlanImportV1 };
const sourceRequest = (source: PlanSource) => (source.kind === 'import' ? source.document : source);
type PlanError = {
  code:
    | 'not_found'
    | 'corrupt_row'
    | 'plan_inputs_unavailable'
    | 'plan_inputs_changed'
    | 'plan_generation_failed'
    | 'plan_conflict'
    | 'plan_blocked'
    | 'invalid_import'
    | 'stale_revision';
  requiredItems?: readonly ProfileRequiredItem[];
  check?: PlanCheck;
  reason?: string;
  suggestion?: 'crazy' | 'standard';
  minimumWeeks?: number;
  maximumDays?: number;
  issues?: PlanImportIssue[];
};

const workoutTitles: Record<PlanWorkout['purpose'], string> = {
  aerobic_endurance: 'Chạy nhẹ',
  long_endurance: 'Chạy dài',
  recovery: 'Chạy hồi phục',
  running_economy: 'Chạy nhẹ và tăng tốc ngắn',
  lactate_threshold: 'Chạy ngưỡng',
  vo2max: 'Chạy biến tốc',
  race_specific: 'Chạy theo pace race',
  benchmark_test: 'Test lấy mốc',
};

function projectWorkouts(plan: PlanPreview['plan']): WorkoutWrite[] {
  const workouts: PlanWorkout[] = plan.weeks.flatMap(({ workouts }) => workouts);
  return workouts.map((workout, index) => ({
    seq: index + 1,
    localDate: workout.date,
    type: workout.purpose,
    title:
      'title' in workout && typeof workout.title === 'string'
        ? workout.title
        : workoutTitles[workout.purpose],
    structure: canonicalJson(workout.segments),
    plannedDistanceM: workout.distanceM,
    plannedDurationS: workout.durationS,
    trace: canonicalJson(workout.trace),
  }));
}

function sameWorkouts(plan: PlanPreview['plan'], projection: string) {
  const expected = projectWorkouts(plan).map((row) => [
    row.seq,
    row.localDate,
    row.type,
    row.title,
    row.structure,
    row.plannedDistanceM,
    row.plannedDurationS,
    row.trace,
  ]);
  // SQLite sinh mảng này từ các cột sẽ dùng để hiển thị và đồng bộ bài.
  return canonicalJson(JSON.parse(projection) as unknown) === canonicalJson(expected);
}

function unavailable(profile: Profile): PlanError {
  return {
    code: 'plan_inputs_unavailable',
    requiredItems: profile.readiness.requiredItems.filter(({ status }) => status !== 'ok'),
  };
}

function snapshotFor(profile: Profile, request: PlanSource) {
  if (!profile.inputs) return err(unavailable(profile));
  if (request.kind === 'crazy') {
    const snapshot = prepareCrazySnapshot(
      profile.inputs,
      {
        race: { ...profile.inputs.race, date: LocalDateSchema.parse(profile.inputs.race.date) },
        benchmarkChoice: request.benchmarkChoice,
        longRunWeekday: request.longRunWeekday,
      },
      profile.today,
    );
    return snapshot.ok
      ? ok({ kind: 'crazy' as const, snapshot: snapshot.value })
      : err({ code: 'plan_generation_failed' as const, reason: snapshot.error });
  }
  const snapshot = PlanPreparationSnapshotSchema.safeParse({
    ...profile.inputs,
    today: profile.today,
  });
  if (snapshot.success && request.kind === 'import')
    return ok({ kind: 'import' as const, snapshot: snapshot.data, document: request.document });
  return snapshot.success
    ? ok({ kind: 'standard' as const, snapshot: snapshot.data })
    : err(unavailable(profile));
}

type EngineInput =
  | Omit<Extract<PlanUnderCheck, { kind: 'standard' }>, 'plan'>
  | Omit<Extract<PlanUnderCheck, { kind: 'crazy' }>, 'plan'>
  | Omit<Extract<PlanUnderCheck, { kind: 'import' }>, 'plan'>;

function storageSnapshot(input: EngineInput) {
  return input.kind === 'import'
    ? {
        format: 'runplanner.plan-import-snapshot/v1',
        inputs: input.snapshot,
        document: input.document,
      }
    : input.snapshot;
}

function generate(input: EngineInput): Result<PlanUnderCheck, PlanError> {
  if (input.kind === 'import') {
    const generated = buildImportedPlan(input.snapshot, input.document);
    if (generated.ok) return ok({ ...input, plan: generated.value });
    const { code, path, suggestion, minimumWeeks } = generated.error;
    const issues = [{ path: [...path], message: importMessages[code] }];
    return err({
      code: suggestion
        ? 'plan_generation_failed'
        : path.length
          ? 'invalid_import'
          : 'plan_inputs_unavailable',
      issues,
      reason: code,
      suggestion,
      minimumWeeks,
    });
  }
  if (input.kind === 'crazy') {
    const generated = generateCrazyPlan(input.snapshot);
    if (generated.ok) return ok({ ...input, plan: generated.value });
    return err({
      code: 'plan_generation_failed',
      reason: generated.error.code,
      suggestion: 'suggestion' in generated.error ? generated.error.suggestion : undefined,
    });
  }
  if (standardPlanTooFar(input.snapshot.today, input.snapshot.race.date))
    return err({
      code: 'plan_generation_failed',
      reason: 'STANDARD_PLAN_TOO_FAR',
      maximumDays: MAX_STANDARD_PLAN_DAYS,
    });
  const generated = generateStandardPlan(input.snapshot);
  if (generated.ok) return ok({ ...input, plan: generated.value });
  return err({
    code: 'plan_generation_failed',
    reason: generated.error.code,
    suggestion: 'suggestion' in generated.error ? generated.error.suggestion : undefined,
    minimumWeeks: 'minimumWeeks' in generated.error ? generated.error.minimumWeeks : undefined,
  });
}

async function prepare(profile: Profile, request: PlanSource) {
  const scoped = snapshotFor(profile, request);
  if (!scoped.ok) return scoped;
  const generated = generate(scoped.value);
  if (!generated.ok)
    return generated.error.code === 'plan_inputs_unavailable'
      ? err({ ...unavailable(profile), ...generated.error })
      : generated;
  const { snapshot: inputs, plan } = generated.value;
  const snapshot = storageSnapshot(generated.value);
  const check = validatePlan(generated.value, { requiredItems: profile.readiness.requiredItems });
  const profileRevision = await hashPlanJson(profile.verificationInputs);
  const preview = PlanPreviewSchema.parse({
    kind: request.kind,
    request: sourceRequest(request),
    plan,
    check,
    ...(generated.value.kind === 'import'
      ? { warnings: importedPlanWarnings(generated.value.plan, inputs) }
      : {}),
    startDate: inputs.today,
    revision: await planReviewRevision(snapshot, plan, check, profileRevision),
  });
  return ok({ preview, snapshot, profileRevision });
}

function restore(stored: StoredPlan): Result<PlanUnderCheck, 'corrupt_row'> {
  const { inputsSnapshot } = stored.row;
  if (stored.data.kind === 'import') {
    const parsed = parseSnapshot(ImportedPlanSnapshotSchema, inputsSnapshot);
    return parsed
      ? ok({
          kind: 'import',
          snapshot: parsed.inputs,
          document: parsed.document,
          plan: stored.data.plan,
        })
      : err('corrupt_row');
  }
  if (stored.data.kind === 'crazy') {
    const snapshot = parseSnapshot(CrazyPlanSnapshotSchema, inputsSnapshot);
    return snapshot ? ok({ kind: 'crazy', snapshot, plan: stored.data.plan }) : err('corrupt_row');
  }
  const snapshot = parseSnapshot(PlanPreparationSnapshotSchema, inputsSnapshot);
  return snapshot ? ok({ kind: 'standard', snapshot, plan: stored.data.plan }) : err('corrupt_row');
}

function parseSnapshot<T>(
  schema: { safeParse: (raw: unknown) => { success: true; data: T } | { success: false } },
  raw: string,
): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function markProjectionMismatch(check: PlanCheck): PlanCheck {
  return {
    ...check,
    approvable: false,
    results: check.results.map((rule) =>
      rule.code !== 'V13' || rule.status === 'fail'
        ? rule
        : {
            ...rule,
            status: 'fail',
            violations: [
              {
                reason: 'NOT_REPRODUCIBLE',
                weekIndex: null,
                date: null,
                actual: null,
                threshold: null,
              },
            ],
          },
    ),
  };
}

function ref(active: StoredPlan['active']) {
  return active && { id: active.id, revision: active.revision, name: active.name };
}

function detail(stored: StoredPlan, today: LocalDate): PlanDetail {
  const { data } = stored;
  const preview =
    data.kind === 'import'
      ? { kind: data.kind, request: data.request, plan: data.plan, warnings: data.warnings }
      : data.kind === 'crazy'
        ? { kind: data.kind, request: data.request, plan: data.plan }
        : { kind: data.kind, request: data.request, plan: data.plan };
  return {
    ...preview,
    startDate: data.startDate,
    revision: data.revision,
    check: data.check,
    id: stored.row.id,
    status: stored.row.status,
    active: ref(stored.active),
    today,
  };
}

export function createPlansService(
  repo: PlanRepo,
  inspect: ProfileService['inspect'],
  today: () => LocalDate,
  userId: string,
) {
  async function get(id: string): Promise<Result<PlanDetail, PlanError>> {
    const found = await repo.get(id);
    return found.ok ? ok(detail(found.value, today())) : err({ code: found.error });
  }

  async function replaySave(id: string, revision: string, request: PlanSource, attemptId?: string) {
    const found = await repo.get(id);
    if (!found.ok) return err({ code: found.error } satisfies PlanError);
    if (
      found.value.data.revision !== revision ||
      found.value.data.kind !== request.kind ||
      canonicalJson(found.value.data.request) !== canonicalJson(sourceRequest(request)) ||
      found.value.data.attemptId !== attemptId
    )
      return err({ code: 'plan_conflict' } satisfies PlanError);
    return ok(detail(found.value, today()));
  }

  async function saveDraft(
    request: PlanSource,
    saveId: string,
    revision: string,
    attemptId?: string,
  ): Promise<Result<PlanDetail, PlanError>> {
    // UUID v8 từ khoá của lần lưu và chủ. Cùng khoá gửi lại cho cùng plan,
    // còn hai người dùng có thể chọn cùng khoá mà không đụng PK.
    const key = await hashPlanJson([userId, saveId]);
    const id = `${key.slice(0, 8)}-${key.slice(8, 12)}-8${key.slice(13, 16)}-8${key.slice(17, 20)}-${key.slice(20, 32)}`;
    // Lần lưu đã ghi xong có thể được trả lại sau khi trình duyệt mất phản hồi.
    const previous = await replaySave(id, revision, request, attemptId);
    if (previous.ok || previous.error.code !== 'not_found') return previous;

    const profile = await inspect(attemptId, undefined, 'guarded');
    const { today: checkedOn, sourceRevision } = profile;
    if (sourceRevision === undefined) return err({ code: 'corrupt_row' });
    const prepared = await prepare(profile, request);
    if (!prepared.ok) return prepared;
    const { preview, snapshot, profileRevision } = prepared.value;
    if (preview.revision !== revision)
      return err({ code: 'plan_inputs_changed', check: preview.check });

    const stored: StoredPlanData = { ...preview, attemptId, profileRevision, format: 1 };
    const saved = await repo.save(
      {
        id,
        kind: request.kind,
        name: sourceRequest(request).name,
        raceDate: preview.plan.race.date,
        engineVersion: preview.plan.engineVersion,
        inputsSnapshot: canonicalJson(snapshot),
        inputsHash: await hashPlanJson(snapshot),
        validation: canonicalJson(stored),
      },
      projectWorkouts(preview.plan),
      sourceRevision,
      checkedOn,
    );
    if (!saved.ok && saved.error !== 'plan_conflict') return err({ code: saved.error });
    const result = await replaySave(id, revision, request, attemptId);
    if (!saved.ok && !result.ok && result.error.code === 'not_found')
      return err({ code: saved.error });
    return result;
  }

  return {
    get,
    async list(cursor?: string): Promise<Result<PlansList, PlanError>> {
      const list = await repo.list(cursor);
      return list.ok ? list : err({ code: list.error });
    },

    async preview(
      request: PlanSource,
      attemptId?: string,
    ): Promise<Result<PlanPreview, PlanError>> {
      const prepared = await prepare(await inspect(attemptId), request);
      return prepared.ok ? ok(prepared.value.preview) : prepared;
    },

    save({ saveId, revision, ...request }: SavePlanRequest, attemptId?: string) {
      return saveDraft(request, saveId, revision, attemptId);
    },

    saveImport(document: PlanImportV1, saveId: string, revision: string, attemptId?: string) {
      return saveDraft({ kind: 'import', document }, saveId, revision, attemptId);
    },

    async activate(
      id: string,
      revision: string,
      expectedActive: ActivePlanRef | null,
    ): Promise<Result<PlanDetail, PlanError>> {
      const found = await repo.get(id);
      if (!found.ok) return err({ code: found.error });
      const stored = found.value;
      if (stored.data.revision !== revision) return err({ code: 'stale_revision' });
      if (stored.row.status !== 'draft') return err({ code: 'plan_conflict' });
      const active = stored.active;
      if (
        (active?.id ?? null) !== (expectedActive?.id ?? null) ||
        (active?.revision ?? null) !== (expectedActive?.revision ?? null)
      )
        return err({ code: 'plan_conflict' });

      const profile = await inspect(stored.data.attemptId, undefined, 'guarded');
      const { today: checkedOn, sourceRevision } = profile;
      if (sourceRevision === undefined) return err({ code: 'corrupt_row' });
      const restored = restore(stored);
      if (!restored.ok) return err({ code: restored.error });
      // V13 tái sinh lịch từ snapshot và so với lịch đã lưu. V01 dùng dữ liệu vừa đọc.
      let check = validatePlan(restored.value, { requiredItems: profile.readiness.requiredItems });
      const snapshot = storageSnapshot(restored.value);
      if (
        canonicalJson(snapshot) !== stored.row.inputsSnapshot ||
        (await hashPlanJson(snapshot)) !== stored.row.inputsHash ||
        (restored.value.kind === 'import' &&
          canonicalJson(restored.value.document) !== canonicalJson(stored.data.request)) ||
        !sameWorkouts(stored.data.plan, stored.projection)
      )
        check = markProjectionMismatch(check);
      if (!check.approvable) return err({ ...unavailable(profile), code: 'plan_blocked', check });
      const current = snapshotFor(
        profile,
        stored.data.kind === 'import'
          ? { kind: 'import', document: stored.data.request }
          : stored.data.request,
      );
      if (
        !current.ok ||
        canonicalJson(storageSnapshot(current.value)) !== stored.row.inputsSnapshot ||
        (await hashPlanJson(profile.verificationInputs)) !== stored.data.profileRevision
      )
        return err({ code: 'plan_inputs_changed', check });

      const activated = await repo.activate({
        id,
        expectedActive,
        sourceRevision,
        checkedOn,
        inputsHash: stored.row.inputsHash,
        snapshot: stored.row.inputsSnapshot,
        stored: stored.row.validation,
        projection: stored.projection,
      });
      if (!activated) {
        const changed = (await repo.sourceRevision(checkedOn)) !== sourceRevision;
        return err({ code: changed ? 'plan_inputs_changed' : 'plan_conflict' });
      }
      const applied: StoredPlan = {
        ...stored,
        row: { ...stored.row, status: 'active' },
        data: { ...stored.data, check },
        active: {
          id,
          revision,
          name: stored.data.request.name,
          kind: stored.data.kind,
          status: 'active',
          startDate: stored.data.startDate,
          raceDate: stored.data.plan.race.date,
          distanceM: stored.data.plan.race.distanceM,
          weeks: stored.data.plan.weeks.length,
          createdAt: stored.row.createdAt,
        },
      };
      return ok(detail(applied, profile.today));
    },
  };
}
