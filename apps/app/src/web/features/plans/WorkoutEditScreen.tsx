import {
  PLAN_IMPORT_LIMITS,
  WorkoutEditSchema,
  type PlanDetail,
  type PlanWorkout,
  type WorkoutEditor,
} from '@run-planner/contracts';
import { Button, Card, Field, SelectField, SourceTag, formatNumberVi } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { plansApi } from './api';
import { shortDate } from './crazy-format';
import {
  formatPlanDate,
  formatPlanKm,
  formatPlanTime,
  formatPlanWeekday,
  formatWeekKm,
} from './format';
import { importIssueLocation } from './import-format';
import { PlanCheckResult } from './PlanCheckScreen';
import { PlanLayout, type PlanNavigation } from './PlanLayout';
import { PlanWarnings } from './PlanWarnings';
import { ruleText } from './rule-text';
import { WorkoutSteps, type ZoneTargets } from './WorkoutSteps';
import { fromDraft, toDraft, workoutKindLabels, type WorkoutDraft } from './workout-edit-format';

const PREVIEW_DELAY_MS = 500;
const limitMessages: Record<string, string> = {
  too_many_nodes: `Mỗi bài tối đa ${PLAN_IMPORT_LIMITS.nodes} mục, tính cả bước trong khối lặp.`,
  too_many_workout_steps: `Mỗi bài tối đa ${PLAN_IMPORT_LIMITS.workoutSteps} bước sau khi bung lặp.`,
};

type Plan = PlanDetail['plan'];
type Props = PlanNavigation & {
  planId: string;
  workoutId: string;
  /** Có khi vừa quay lại từ màn bổ sung dữ liệu. */
  attemptId?: string;
  initialDraft?: WorkoutDraft;
  onData: (draft: WorkoutDraft) => void;
};

const runsOf = (plan: Plan): PlanWorkout[] =>
  plan.weeks.flatMap(({ workouts }): PlanWorkout[] => workouts);
const zoneTargets = (plan: Plan): ZoneTargets =>
  new Map(
    runsOf(plan).flatMap(({ segments }) => segments.map((part) => [part.zone, part] as const)),
  );
const fastDistance = ({ segments }: PlanWorkout) =>
  segments.reduce((sum, { zone, distanceM }) => sum + (zone === 'E' ? 0 : (distanceM ?? 0)), 0);

function goalText({ plan }: PlanDetail) {
  const target = plan.goal?.levels.find(({ tier }) => tier === 'target');
  return target ? formatPlanTime(target.timeS) : 'chưa có';
}

export function WorkoutEditScreen(props: Props) {
  const { planId, workoutId, onLink } = props;
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof plansApi.workout>>>();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    void plansApi.workout(planId, workoutId, abort.signal).then((response) => {
      if (!abort.signal.aborted) setLoaded(response);
    });
    return () => abort.abort();
  }, [planId, workoutId, reload]);

  function retry() {
    setLoaded(undefined);
    setReload((value) => value + 1);
  }

  if (loaded?.data)
    return (
      <WorkoutForm
        {...props}
        // Tải lại vì plan đã đổi thì bắt đầu từ nội dung mới nhất.
        initialDraft={reload === 0 ? props.initialDraft : undefined}
        editor={loaded.data}
        onReload={retry}
      />
    );
  return (
    <PlanLayout
      title="Sửa bài tập"
      back={{ href: `/plans/${planId}`, label: 'Lịch plan' }}
      onLink={onLink}
    >
      {loaded ? (
        <Card as="div">
          <p role="alert" className="m-0 text-err">
            {loaded.error.message}
          </p>
          <Button variant="secondary" onClick={retry}>
            Thử lại
          </Button>
        </Card>
      ) : (
        <p role="status">Đang tải bài tập…</p>
      )}
    </PlanLayout>
  );
}

function WorkoutForm({
  editor,
  planId,
  workoutId,
  attemptId,
  initialDraft,
  navigate,
  onLink,
  onData,
  onReload,
}: Props & { editor: WorkoutEditor; onReload: () => void }) {
  const { plan, form, dates, stepsEditable } = editor;
  const planHref = `/plans/${planId}`;
  const [draft, setDraft] = useState(() => initialDraft ?? toDraft(form));
  const [outcome, setOutcome] = useState<{
    body: string;
    result: Awaited<ReturnType<typeof plansApi.previewWorkout>>;
  }>();
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const update = (part: Partial<WorkoutDraft>) => setDraft((value) => ({ ...value, ...part }));

  const input = fromDraft(draft);
  const parsed = WorkoutEditSchema.safeParse(input);
  const titleInvalid = !WorkoutEditSchema.shape.title.safeParse(input.title).success;
  const body = parsed.success ? JSON.stringify(input) : undefined;
  const changed = body !== JSON.stringify(fromDraft(toDraft(form)));
  // Kết quả chỉ dùng khi còn khớp form, nên phản hồi cũ không bật được nút Lưu.
  const result = changed && outcome?.body === body ? outcome?.result : undefined;
  const preview = result?.data;
  const error = result?.error;

  useEffect(() => {
    if (body === undefined || !changed) return;
    const abort = new AbortController();
    const request = { planId, workoutId, revision: plan.revision, body, attemptId };
    const timer = window.setTimeout(() => {
      void plansApi.previewWorkout(request, abort.signal).then((response) => {
        if (!abort.signal.aborted) setOutcome({ body, result: response });
      });
    }, PREVIEW_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [body, changed, planId, workoutId, plan.revision, attemptId, retry]);

  const run = changed
    ? preview && runsOf(preview.plan).find(({ date }) => date === draft.date)
    : runsOf(plan.plan).find(({ date }) => date === form.date);
  const check = error?.check ?? preview?.check;
  const benchmarkAgeDays =
    editor.expiredSnapshotBenchmarkAgeDays ??
    check?.results.find(({ code }) => code === 'V01')?.benchmarkAgeWaiverDays;
  const blocked =
    check?.results.filter(({ severity, status }) => severity === 'block' && status === 'fail') ??
    [];
  const canSave = !saving && !!preview?.check.approvable;
  const weekIndex = plan.plan.weeks.findIndex(
    ({ startDate, endDate }) => startDate <= form.date && form.date <= endDate,
  );
  const weekKm = (value: PlanDetail) => formatWeekKm(value.plan.weeks[weekIndex]?.distanceM ?? 0);
  const mustReload = error?.code === 'stale_revision' || error?.code === 'plan_conflict';

  async function save() {
    if (!canSave || body === undefined) return;
    setSaving(true);
    const response = await plansApi.saveWorkout({
      planId,
      workoutId,
      revision: plan.revision,
      body,
      attemptId,
    });
    // Mất phản hồi sau khi D1 đã ghi: plan đang lưu mang đúng revision vừa xem trước.
    const reread =
      response.error?.code === 'network' || response.error?.code === 'internal'
        ? await plansApi.get(planId)
        : undefined;
    if (response.data || reread?.data?.revision === preview.revision) {
      navigate(planHref);
      return;
    }
    setSaving(false);
    // Lỗi lúc lưu thay kết quả xem trước, nên phải tính lại mới lưu tiếp được.
    setOutcome({ body, result: { error: response.error } });
  }

  const limit = parsed.error?.issues.map(({ message }) => limitMessages[message]).find(Boolean);
  const status = saving
    ? 'Đang lưu bài tập…'
    : !parsed.success || error
      ? null
      : !changed
        ? 'Chưa có thay đổi.'
        : !preview
          ? 'Đang tính lại lịch…'
          : preview.check.approvable
            ? 'Có thể lưu.'
            : null;
  const totals = [
    ['Tổng', run && formatPlanKm(run.distanceM)],
    ['Thời gian', run && formatPlanTime(run.durationS)],
    ['Chạy nhanh', run && formatPlanKm(fastDistance(run))],
  ];
  const comparisons = preview
    ? [
        [`Km tuần ${formatNumberVi(weekIndex + 1)}`, weekKm(plan), weekKm(preview)],
        ['Thời gian mục tiêu', goalText(plan), goalText(preview)],
      ]
    : [];

  return (
    <PlanLayout
      title="Sửa bài tập"
      context={`Tuần ${formatNumberVi(weekIndex + 1)} · ${formatPlanWeekday(form.date)} ${formatPlanDate(form.date)}`}
      back={{ href: planHref, label: 'Lịch plan' }}
      onLink={onLink}
    >
      <div className="grid min-w-0 items-start gap-4 min-[900px]:grid-cols-2 min-[900px]:gap-6">
        <fieldset
          disabled={saving}
          aria-label="Nội dung bài tập"
          className="m-0 grid min-w-0 gap-4 border-0 p-0"
        >
          <Card as="div">
            <Field
              label="Tên bài"
              value={draft.title}
              maxLength={100}
              autoComplete="off"
              error={titleInvalid && 'Nhập tên bài trên một dòng, từ 1 đến 100 ký tự.'}
              onChange={(event) => update({ title: event.currentTarget.value })}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <SelectField
                label="Loại"
                value={draft.kind}
                disabled={!stepsEditable}
                onChange={(event) =>
                  update({ kind: event.currentTarget.value as WorkoutDraft['kind'] })
                }
              >
                {Object.entries(workoutKindLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Ngày"
                value={draft.date}
                disabled={dates.length < 2}
                aria-describedby="workout-dates"
                onChange={(event) => update({ date: event.currentTarget.value })}
              >
                {dates.map((date) => (
                  <option key={date} value={date}>
                    {formatPlanWeekday(date)} {shortDate(date)}
                  </option>
                ))}
              </SelectField>
            </div>
            <p id="workout-dates" className="m-0 text-[13px] text-ink-2">
              {dates.length < 2
                ? 'Không còn ngày rảnh để dời trong cùng tuần và cùng giai đoạn.'
                : 'Chỉ dời được sang ngày rảnh trong cùng tuần và cùng giai đoạn.'}
            </p>
          </Card>
          <WorkoutSteps
            kind={draft.kind}
            steps={draft.steps}
            targets={zoneTargets(preview?.plan ?? plan.plan)}
            editable={stepsEditable}
            onChange={(steps) => update({ steps })}
          />
          {!stepsEditable && (
            <p className="m-0 text-sm text-ink-2">
              Plan này chưa có pace từ mốc chạy hoặc chỉ gồm chạy nhẹ, nên chỉ đổi được tên và ngày.
            </p>
          )}
        </fieldset>
        <section aria-label="Kết quả sau khi sửa" className="grid min-w-0 gap-4">
          <Card as="div" className="gap-2">
            <dl className="m-0 grid grid-cols-3 gap-2 text-center">
              {totals.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-ink-2">{label}</dt>
                  <dd className="m-0 text-lg font-bold">{value ?? '—'}</dd>
                </div>
              ))}
            </dl>
            {comparisons.length > 0 && (
              <dl className="m-0 grid gap-1 border-t border-hairline pt-2 text-sm">
                {comparisons.map(([label, from, to]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-x-3">
                    <dt className="text-ink-2">{label}</dt>
                    <dd className="m-0 font-semibold">
                      {from === to ? `${to} (không đổi)` : `${from} → ${to}`}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <SourceTag source="app" className="self-center" />
          </Card>
          <Card title="Lưu thay đổi">
            <p className="m-0 text-sm text-ink-2">
              Chỉ đổi bài này. App tính lại pace, km tuần và mục tiêu. Chưa hỗ trợ đồng bộ đồng hồ.
            </p>
            {benchmarkAgeDays !== undefined && (
              <div className="grid justify-items-start gap-2 rounded-xl bg-warn-bg p-3 text-sm text-warn">
                <p role="status" className="m-0 tabular-nums">
                  Mốc chạy đã quá {formatNumberVi(benchmarkAgeDays / 7)} tuần. Pace vẫn theo mốc cũ,
                  nên test lại.
                </p>
                <SourceTag source="rule" />
              </div>
            )}
            <p role="status" className="m-0 text-sm font-semibold empty:hidden">
              {status}
            </p>
            {!parsed.success && (
              <p role="alert" className="m-0 rounded-xl bg-err-bg p-3 text-sm text-err">
                {limit ?? 'Hãy sửa các ô chưa hợp lệ để tính lại lịch.'}
              </p>
            )}
            {(error || blocked.length > 0) && (
              <div role="alert" className="rounded-xl bg-err-bg p-3 text-sm wrap-anywhere text-err">
                <p className="m-0 font-semibold">
                  {blocked.length > 0 ? 'Chưa lưu được vì quy tắc Chặn chưa đạt:' : error?.message}
                </p>
                {(blocked.length > 0 || Boolean(error?.issues?.length)) && (
                  <ul className="mb-0 list-disc pl-5">
                    {blocked.map((rule) => {
                      const { title, violations } = ruleText(rule);
                      return (
                        <li key={rule.code}>
                          {title}
                          {violations[0] && `: ${violations[0]}`}
                        </li>
                      );
                    })}
                    {error?.issues?.map(({ path, message }, i) => {
                      const location = importIssueLocation(path, null);
                      return (
                        <li key={i}>
                          {location && `${location}: `}
                          {message}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
            {blocked.some(({ code }) => code === 'V01') && (
              <Button variant="secondary" onClick={() => onData(draft)}>
                Bổ sung dữ liệu lập plan
              </Button>
            )}
            {error?.code === 'plan_inputs_changed' && (
              <Button variant="secondary" href={`${planHref}/check`} onClick={onLink}>
                Kiểm tra bản nháp
              </Button>
            )}
            {(error?.code === 'network' || error?.code === 'internal') && (
              <Button
                variant="secondary"
                onClick={() => {
                  setOutcome(undefined);
                  setRetry((value) => value + 1);
                }}
              >
                Thử lại
              </Button>
            )}
            {mustReload ? (
              <Button fullWidth onClick={onReload}>
                Tải lại bài tập
              </Button>
            ) : (
              <Button fullWidth disabled={!canSave} onClick={() => void save()}>
                Lưu bài tập
              </Button>
            )}
          </Card>
          {preview && <PlanWarnings warnings={preview.warnings ?? []} />}
          {check && <PlanCheckResult check={check} />}
        </section>
      </div>
    </PlanLayout>
  );
}
