import {
  CrazyPlanSnapshotSchema,
  EditedPlanSnapshotSchema,
  ImportedPlanSnapshotSchema,
  LocalDateSchema,
  PLAN_IMPORT_DAYS,
  PlanPreparationSnapshotSchema,
  PlanPreviewSchema,
  StoredPlanDataSchema,
  WorkoutEditSchema,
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
  type WorkoutEdit,
  type WeekEditor,
  type WeekReschedule,
  type WorkoutEditor,
} from '@run-planner/contracts';
import {
  BENCHMARK_RULES,
  buildImportedPlan,
  addDays,
  daysBetween,
  deriveWorkoutCriteria,
  easyReplacement,
  generateCrazyPlan,
  generateStandardPlan,
  importedPlanWarnings,
  pickHardWorkout,
  planRevision,
  validatePlan,
  weekRescheduleDays,
  workoutEditDates,
  isScheduledDay,
  workoutInstruction,
  workoutSeqs,
  type PlanUnderCheck,
  type WorkoutEditError,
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
import { editMessages, importMessages } from './import-body';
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
    | 'invalid_edit'
    | 'plan_archived'
    | 'plan_par_q_positive'
    | 'workout_not_found'
    | 'week_not_found'
    | 'workout_past'
    | 'workout_locked'
    | 'plan_active'
    | 'plan_pushing'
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

function workoutTitle(workout: PlanWorkout) {
  return workout.title ?? workoutTitles[workout.purpose];
}

function projectWorkouts(
  plan: PlanPreview['plan'],
  edits?: PlanUnderCheck['edits'],
): WorkoutWrite[] {
  const seqs = workoutSeqs(plan, edits);
  const workouts: PlanWorkout[] = plan.weeks.flatMap(({ workouts }) => workouts);
  return workouts.map((workout, index) => ({
    seq: seqs[index]!,
    localDate: workout.date,
    type: workout.purpose,
    title: workoutTitle(workout),
    structure: canonicalJson(workout.segments),
    plannedDistanceM: workout.distanceM,
    plannedDurationS: workout.durationS,
    trace: canonicalJson(workout.trace),
    criteria: canonicalJson(deriveWorkoutCriteria(workout.segments, workout.trace)),
  }));
}

function projectionRows(items: readonly WorkoutWrite[]) {
  return [...items]
    .sort((a, b) => a.seq - b.seq)
    .map((row) => [
      row.seq,
      row.localDate,
      row.type,
      row.title,
      row.structure,
      row.plannedDistanceM,
      row.plannedDurationS,
      row.trace,
    ]);
}

/** Snapshot, hash và các bài đã lưu còn khớp với nội dung V13 sẽ phát lại. */
async function isIntact(stored: StoredPlan, restored: PlanUnderCheck) {
  const snapshot = storageSnapshot(restored);
  // SQLite sinh mảng này từ các cột sẽ dùng để hiển thị và đồng bộ bài.
  return (
    canonicalJson(snapshot) === stored.row.inputsSnapshot &&
    (await hashPlanJson(snapshot)) === stored.row.inputsHash &&
    (restored.kind !== 'import' ||
      canonicalJson(restored.document) === canonicalJson(stored.data.request)) &&
    canonicalJson(JSON.parse(stored.projection) as unknown) ===
      canonicalJson(projectionRows(projectWorkouts(stored.data.plan, restored.edits)))
  );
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
    // Chế độ Cơ bản không có Crazy mode (T59, spec §1.3).
    if (profile.inputs.planMode === 'basic')
      return err({
        code: 'plan_generation_failed' as const,
        reason: 'CRAZY_NEEDS_ADVANCED' as const,
      });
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
  const base = baseSnapshot(input);
  return input.edits?.length
    ? { format: 'runplanner.plan-edit-snapshot/v1', base, edits: input.edits }
    : base;
}

function baseSnapshot(input: EngineInput) {
  return input.kind === 'import'
    ? {
        format: 'runplanner.plan-import-snapshot/v1',
        inputs: input.snapshot,
        document: input.document,
      }
    : input.snapshot;
}

/** Bọc lỗi sửa bài để phân biệt với lỗi sinh lịch. */
function revision({ snapshot, edits }: EngineInput) {
  const revise = planRevision(snapshot, edits);
  return (
    revise &&
    ((draft: Parameters<typeof revise>[0]) => {
      const revised = revise(draft);
      return revised.ok ? revised : err({ code: 'EDIT_REJECTED' as const, cause: revised.error });
    })
  );
}

function editError({ code, path }: WorkoutEditError): Result<never, PlanError> {
  if (code === 'EDIT_WORKOUT_LOCKED') return err({ code: 'workout_locked' });
  const message = { ...importMessages, ...editMessages }[code];
  return err({ code: 'invalid_edit', issues: [{ path: [...path], message }] });
}

function generate(input: EngineInput): Result<PlanUnderCheck, PlanError> {
  const revise = revision(input);
  if (input.kind === 'import') {
    const generated = buildImportedPlan(input.snapshot, input.document, revise);
    if (generated.ok) return ok({ ...input, plan: generated.value });
    if (generated.error.code === 'EDIT_REJECTED') return editError(generated.error.cause);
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
    const generated = generateCrazyPlan(input.snapshot, revise);
    if (generated.ok) return ok({ ...input, plan: generated.value });
    if (generated.error.code === 'EDIT_REJECTED') return editError(generated.error.cause);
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
  const generated = generateStandardPlan(input.snapshot, revise);
  if (generated.ok) return ok({ ...input, plan: generated.value });
  if (generated.error.code === 'EDIT_REJECTED') return editError(generated.error.cause);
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
  let inputsSnapshot: unknown;
  try {
    inputsSnapshot = JSON.parse(stored.row.inputsSnapshot);
  } catch {
    return err('corrupt_row');
  }
  const edited = EditedPlanSnapshotSchema.safeParse(inputsSnapshot);
  const restored = restoreBase(stored, edited.success ? edited.data.base : inputsSnapshot);
  return restored.ok && edited.success
    ? ok({ ...restored.value, edits: edited.data.edits })
    : restored;
}

function restoreBase(
  stored: StoredPlan,
  inputsSnapshot: unknown,
): Result<PlanUnderCheck, 'corrupt_row'> {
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
  raw: unknown,
): T | null {
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Bản nháp phải dựa trên đúng hồ sơ hiện tại. Phần đã sửa không ảnh hưởng phép so này. */
async function hasCurrentInputs(stored: StoredPlan, restored: PlanUnderCheck, profile: Profile) {
  const { data } = stored;
  const current = snapshotFor(
    profile,
    data.kind === 'import' ? { kind: 'import', document: data.request } : data.request,
  );
  return (
    current.ok &&
    canonicalJson(baseSnapshot(current.value)) === canonicalJson(baseSnapshot(restored)) &&
    (await hashPlanJson(profile.verificationInputs)) === data.profileRevision
  );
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

function expectedContent({ row, projection }: StoredPlan) {
  return {
    id: row.id,
    inputsHash: row.inputsHash,
    snapshot: row.inputsSnapshot,
    stored: row.validation,
    projection,
  };
}

/** Chỉ dẫn hiện tại của một bài: bản đã sửa, bản import, hoặc đọc ngược từ bài engine xếp. */
function currentInstruction(restored: PlanUnderCheck, seq: number, workout: PlanWorkout) {
  const edit = restored.edits?.find((run) => run.seq === seq);
  if (edit) return { title: edit.title, kind: edit.kind, steps: edit.steps };
  if (restored.kind === 'import') {
    const { date } = workout;
    const week = restored.plan.weeks.findIndex(
      ({ startDate, endDate }) => date >= startDate && date <= endDate,
    );
    const day = PLAN_IMPORT_DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];
    const run = restored.document.weeks[week]?.workouts.find((item) => item.day === day);
    if (run) return { title: run.title, kind: run.kind, steps: run.steps };
  }
  return { title: workoutTitle(workout), ...workoutInstruction(workout) };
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
        ? { kind: data.kind, request: data.request, plan: data.plan, warnings: data.warnings }
        : { kind: data.kind, request: data.request, plan: data.plan, warnings: data.warnings };
  return {
    ...preview,
    startDate: data.startDate,
    revision: data.revision,
    check: data.check,
    id: stored.row.id,
    status: stored.row.status,
    active: ref(stored.active),
    today,
    workouts: stored.items.map(({ id, date }) => ({ id, date: LocalDateSchema.parse(date) })),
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

  /** Plan, bài và đầu vào của một lượt sửa. Bài đã qua ngày, bài test và plan lưu trữ bị khoá. */
  async function openWorkout(id: string, workoutId: string, now: LocalDate) {
    const found = await repo.get(id);
    if (!found.ok) return err<PlanError>({ code: found.error });
    return workoutIn(found.value, workoutId, now);
  }

  function workoutIn(stored: StoredPlan, workoutId: string, now: LocalDate) {
    const item = stored.items.find((run) => run.id === workoutId);
    if (!item) return err<PlanError>({ code: 'workout_not_found' });
    if (stored.row.status === 'archived') return err<PlanError>({ code: 'plan_archived' });
    if (item.date < now) return err<PlanError>({ code: 'workout_past' });
    const restored = restore(stored);
    const workout = stored.data.plan.weeks
      .flatMap(({ workouts }): PlanWorkout[] => workouts)
      .find(({ date }) => date === item.date);
    if (!restored.ok || !workout) return err<PlanError>({ code: 'corrupt_row' });
    if (workout.purpose === 'benchmark_test') return err<PlanError>({ code: 'workout_locked' });
    return ok({ stored, status: stored.row.status, item, workout, restored: restored.value });
  }

  /**
   * Tính lại plan với một bài đã sửa. Mốc lịch sử của snapshot giữ nguyên, V01 và PAR-Q dùng hồ
   * sơ hiện tại. Bản nháp còn phải khớp hồ sơ như khi kích hoạt.
   */
  async function reviseWorkout(
    id: string,
    workoutId: string,
    revision: string,
    form: WorkoutEdit,
    attemptId?: string,
  ) {
    return revise(id, revision, [{ workoutId, form }], attemptId);
  }

  /** Đổi ngày nhiều bài một lần (T19): giữ nguyên nội dung từng bài, chỉ đổi `date`. */
  async function reviseWeek(
    id: string,
    weekStart: LocalDate,
    revision: string,
    { moves }: WeekReschedule,
    attemptId?: string,
  ) {
    return revise(id, revision, moves, attemptId, { start: weekStart, end: addDays(weekStart, 6) });
  }

  async function revise(
    id: string,
    revision: string,
    changes: readonly { workoutId: string; form?: WorkoutEdit; date?: LocalDate }[],
    attemptId?: string,
    /** Đổi lịch tuần: bài và ngày đích đều phải nằm trong tuần này. */
    within?: { start: LocalDate; end: LocalDate },
  ) {
    const now = today();
    const edited: { item: StoredPlan['items'][number]; form: WorkoutEdit }[] = [];
    // Đọc plan một lần: mọi bài dời cùng tính trên một bản lưu.
    const found = await repo.get(id);
    if (!found.ok) return err<PlanError>({ code: found.error });
    let opened: ReturnType<typeof workoutIn> | undefined;
    for (const change of changes) {
      opened = workoutIn(found.value, change.workoutId, now);
      if (!opened.ok) return opened;
      const { item, workout, restored } = opened.value;
      const form =
        change.form ??
        WorkoutEditSchema.safeParse({
          ...currentInstruction(restored, item.seq, workout),
          date: change.date,
        }).data;
      if (!form) return err<PlanError>({ code: 'corrupt_row' });
      if (within && (item.date < within.start || item.date > within.end))
        return err<PlanError>({ code: 'workout_not_found' });
      if (within && (form.date < within.start || form.date > within.end))
        return editError({ code: 'EDIT_DATE_UNAVAILABLE', path: ['date'] });
      edited.push({ item, form });
    }
    // Chỉ là chốt chặn: schema đòi ít nhất một bài.
    if (!opened?.ok) return err<PlanError>({ code: 'workout_not_found' });
    const { stored, status, restored } = opened.value;
    if (stored.data.revision !== revision) return err<PlanError>({ code: 'stale_revision' });

    const attempt = attemptId ?? stored.data.attemptId;
    const profile = await inspect(attempt, undefined, 'guarded');
    const { today: checkedOn, sourceRevision } = profile;
    if (sourceRevision === undefined) return err<PlanError>({ code: 'corrupt_row' });
    for (const { item, form } of edited) {
      if (item.date < checkedOn) return err<PlanError>({ code: 'workout_past' });
      if (form.date < checkedOn)
        return editError({ code: 'EDIT_DATE_UNAVAILABLE', path: ['date'] });
    }
    if (profile.readiness.advisory === 'CONSULT_DOCTOR' && !restored.snapshot.parQPositive)
      return err<PlanError>({ code: 'plan_par_q_positive' });

    const readiness = { requiredItems: profile.readiness.requiredItems };
    const purpose = status === 'active' ? 'active_workout_edit' : 'plan_review';
    // Lịch đang lưu phải còn phát lại được, để engine mới không âm thầm đổi các bài khác.
    let before = validatePlan(restored, readiness, purpose);
    if (!(await isIntact(stored, restored))) before = markProjectionMismatch(before);
    if (before.results.some((rule) => rule.code === 'V13' && rule.status === 'fail'))
      return err<PlanError>({ code: 'plan_blocked', check: before });
    if (status === 'draft' && !(await hasCurrentInputs(stored, restored, profile)))
      return err<PlanError>({ ...unavailable(profile), code: 'plan_inputs_changed' });

    const seqs = new Set(edited.map(({ item }) => item.seq));
    const edits = [
      ...(restored.edits ?? []).filter(({ seq }) => !seqs.has(seq)),
      ...edited.map(({ item, form }) => ({ ...form, seq: item.seq })),
    ].sort((a, b) => a.seq - b.seq);
    const dates = new Map(edited.map(({ item, form }) => [item.id, form.date]));
    const generated = generate({ ...restored, edits });
    if (!generated.ok) return generated;
    const next = generated.value;
    const check = validatePlan(next, readiness, purpose);
    const snapshot = storageSnapshot(next);
    const profileRevision = await hashPlanJson(profile.verificationInputs);
    const data = StoredPlanDataSchema.parse({
      ...stored.data,
      plan: next.plan,
      check,
      warnings: importedPlanWarnings(next.plan, next.snapshot),
      attemptId: attempt,
      profileRevision,
      revision: await planReviewRevision(snapshot, next.plan, check, profileRevision),
    });
    const updated: StoredPlan = {
      ...stored,
      data,
      active:
        stored.active?.id === id ? { ...stored.active, revision: data.revision } : stored.active,
      items: stored.items
        .map((run) => ({ ...run, date: dates.get(run.id) ?? run.date }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
    return ok({
      stored,
      restored,
      status,
      updated,
      next,
      snapshot,
      sourceRevision,
      checkedOn,
      profile,
    });
  }

  async function persist(
    revised: Awaited<ReturnType<typeof revise>>,
  ): Promise<Result<PlanDetail, PlanError>> {
    if (!revised.ok) return revised;
    const {
      stored,
      restored,
      status,
      updated,
      next,
      snapshot,
      sourceRevision,
      checkedOn,
      profile,
    } = revised.value;
    const { data } = updated;
    if (!data.check.approvable)
      return err({ ...unavailable(profile), code: 'plan_blocked', check: data.check });
    const before = new Map(
      projectWorkouts(stored.data.plan, restored.edits).map((run) => [run.seq, canonicalJson(run)]),
    );
    const saved = await repo.update({
      expected: { ...expectedContent(stored), status, sourceRevision, checkedOn },
      row: {
        inputsSnapshot: canonicalJson(snapshot),
        inputsHash: await hashPlanJson(snapshot),
        validation: canonicalJson(data),
      },
      items: projectWorkouts(data.plan, next.edits).filter(
        (run) => before.get(run.seq) !== canonicalJson(run),
      ),
    });
    if (saved) return ok(detail(updated, checkedOn));
    const current = await repo.get(stored.row.id);
    if (current.ok && current.value.data.revision !== stored.data.revision)
      return err({ code: 'stale_revision' });
    const changed = (await repo.sourceRevision(checkedOn)) !== sourceRevision;
    return err({ code: changed ? 'plan_inputs_changed' : 'plan_conflict' });
  }

  return {
    get,
    async workoutEditor(id: string, workoutId: string): Promise<Result<WorkoutEditor, PlanError>> {
      const now = today();
      const opened = await openWorkout(id, workoutId, now);
      if (!opened.ok) return opened;
      const { stored, status, item, workout, restored } = opened.value;
      const form = WorkoutEditSchema.safeParse({
        ...currentInstruction(restored, item.seq, workout),
        date: workout.date,
      });
      if (!form.success) return err({ code: 'corrupt_row' });
      const { plan, snapshot } = restored;
      const { benchmark } = snapshot;
      const maxAgeDays = BENCHMARK_RULES.maxAgeDays;
      const expiredSnapshotBenchmark =
        status === 'active' &&
        benchmark !== null &&
        daysBetween(benchmark.date, now) > maxAgeDays &&
        plan.weeks.some(({ workouts }) =>
          workouts.some(({ trace }) => {
            const source = trace.pace_source?.benchmark;
            return (
              source?.date === benchmark.date &&
              source.distanceM === benchmark.distanceM &&
              source.timeS === benchmark.timeS
            );
          }),
        );
      const dates = workoutEditDates(plan, snapshot, workout.date, now);
      return ok({
        plan: detail(stored, now),
        workoutId,
        form: form.data,
        stepsEditable: plan.status === 'standard' || plan.status === 'crazy',
        dates,
        outsideScheduleDates: dates.filter((date) => !isScheduledDay(snapshot, date)),
        ...(expiredSnapshotBenchmark ? { expiredSnapshotBenchmarkAgeDays: maxAgeDays } : {}),
      });
    },

    /**
     * Bản xem trước đổi bài nặng đầu tiên trong cửa sổ đề xuất của plan đang áp dụng thành chạy
     * nhẹ (T22). Không lưu gì. Không có plan đang áp dụng hoặc bài nặng thì trả `null`.
     */
    async easyInsteadOfHard(window?: { from: number; to: number }): Promise<
      Result<
        {
          planId: string;
          revision: string;
          workoutId: string;
          edit: WorkoutEdit;
          check: PlanDetail['check'];
        } | null,
        PlanError
      >
    > {
      const list = await repo.list(undefined);
      if (!list.ok) return err({ code: list.error });
      const active = list.value.active;
      if (!active) return ok(null);
      const found = await repo.get(active.id);
      if (!found.ok) return err({ code: found.error });
      const stored = found.value;
      const byDate = new Map(
        stored.data.plan.weeks
          .flatMap(({ workouts }): PlanWorkout[] => workouts)
          .map((workout): [string, PlanWorkout] => [workout.date, workout]),
      );
      const runs = stored.items.flatMap(({ id, date }) => {
        const workout = byDate.get(date);
        return workout ? [{ ...workout, id }] : [];
      });
      const target = pickHardWorkout(runs, today(), window);
      if (!target) return ok(null);
      const edit = easyReplacement(target);
      const revised = await reviseWorkout(stored.row.id, target.id, stored.data.revision, edit);
      if (!revised.ok) return revised;
      return ok({
        planId: stored.row.id,
        revision: stored.data.revision,
        workoutId: target.id,
        edit,
        check: revised.value.updated.data.check,
      });
    },

    async previewWorkout(...args: Parameters<typeof reviseWorkout>) {
      const revised = await reviseWorkout(...args);
      return revised.ok ? ok(detail(revised.value.updated, revised.value.checkedOn)) : revised;
    },

    async saveWorkout(
      ...args: Parameters<typeof reviseWorkout>
    ): Promise<Result<PlanDetail, PlanError>> {
      return persist(await reviseWorkout(...args));
    },

    /** Dữ liệu cho màn đổi lịch tuần (T19). */
    async weekEditor(id: string, weekStart: LocalDate): Promise<Result<WeekEditor, PlanError>> {
      const now = today();
      const found = await repo.get(id);
      if (!found.ok) return err({ code: found.error });
      const stored = found.value;
      if (stored.row.status === 'archived') return err({ code: 'plan_archived' });
      const restored = restore(stored);
      if (!restored.ok) return err({ code: 'corrupt_row' });
      const week = weekRescheduleDays(restored.value.plan, restored.value.snapshot, weekStart, now);
      if (!week) return err({ code: 'week_not_found' });
      const ids = new Map(stored.items.map(({ id, date }) => [date, id]));
      const days = [];
      for (const { workout, ...day } of week.days) {
        const workoutId = workout && ids.get(workout.date);
        // Bài trong lịch phải có dòng `workouts` tương ứng; thiếu là dữ liệu hỏng.
        if (workout && !workoutId) return err({ code: 'corrupt_row' });
        days.push({
          ...day,
          workout: workout && workoutId ? { id: workoutId, locked: workout.locked } : null,
        });
      }
      return ok({ ...week, days, plan: detail(stored, now) });
    },

    async previewWeek(...args: Parameters<typeof reviseWeek>) {
      const revised = await reviseWeek(...args);
      return revised.ok ? ok(detail(revised.value.updated, revised.value.checkedOn)) : revised;
    },

    async saveWeek(...args: Parameters<typeof reviseWeek>): Promise<Result<PlanDetail, PlanError>> {
      return persist(await reviseWeek(...args));
    },

    async remove(id: string): Promise<Result<void, PlanError>> {
      const removed = await repo.remove(id, today());
      return removed.ok ? removed : err({ code: removed.error });
    },

    async cancel(id: string): Promise<Result<void, PlanError>> {
      const cancelled = await repo.cancel(id);
      return cancelled.ok ? cancelled : err({ code: cancelled.error });
    },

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
      if (!(await isIntact(stored, restored.value))) check = markProjectionMismatch(check);
      if (!check.approvable) return err({ ...unavailable(profile), code: 'plan_blocked', check });
      if (!(await hasCurrentInputs(stored, restored.value, profile)))
        return err({ code: 'plan_inputs_changed', check });

      const activated = await repo.activate({
        ...expectedContent(stored),
        expectedActive,
        sourceRevision,
        checkedOn,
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
