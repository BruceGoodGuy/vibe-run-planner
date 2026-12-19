import {
  PLAN_IMPORT_LIMITS,
  WorkoutEditSchema,
  type PlanDetail,
  type PlanWorkout,
  type WorkoutEditor,
} from '@run-planner/contracts';
import {
  Button,
  Card,
  ChipGroup,
  Field,
  SelectField,
  SourceTag,
  StickyActionBar,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { plansApi } from './api';
import { shortDate } from './crazy-format';
import {
  formatMinutesSeconds,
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
const zoneTargets = (plan: Plan, run: PlanWorkout | undefined): ZoneTargets =>
  new Map(
    [...runsOf(plan).flatMap(({ segments }) => segments), ...(run?.segments ?? [])].map(
      (part) => [part.zone, part] as const,
    ),
  );
function fastDistance({ segments }: PlanWorkout): number | undefined {
  let total = 0;
  for (const { zone, distanceM } of segments) {
    if (zone === 'E') continue;
    if (distanceM === null) return undefined;
    total += distanceM;
  }
  return total;
}
const workoutKinds = Object.entries(workoutKindLabels).map(([value, label]) => ({ value, label }));

function goalText({ plan }: PlanDetail) {
  const target = plan.goal?.levels.find(({ tier }) => tier === 'target');
  return target ? formatPlanTime(target.timeS) : 'chưa có';
}

function WorkoutChart({ segments }: Pick<PlanWorkout, 'segments'>) {
  const mixed = segments.some(({ zone }) => zone !== 'E');
  return (
    <svg
      aria-hidden="true"
      className="workout-edit-chart"
      viewBox={`0 0 ${segments.length * 24} 50`}
      preserveAspectRatio="none"
    >
      {segments.map(({ zone }, index) => {
        const recovery = mixed && zone === 'E' && index > 0 && index < segments.length - 1;
        const height = zone !== 'E' ? 50 : recovery ? 12 : 20;
        return (
          <rect
            key={index}
            x={index * 24}
            y={50 - height}
            width={22}
            height={height}
            rx={2}
            className={zone !== 'E' ? 'fill-quality' : recovery ? 'fill-rest' : 'fill-easy'}
          />
        );
      })}
    </svg>
  );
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
  const { plan, form, dates, outsideScheduleDates, stepsEditable } = editor;
  const planHref = `/plans/${planId}`;
  const [draft, setDraft] = useState(() => initialDraft ?? toDraft(form));
  const [outcome, setOutcome] = useState<{
    body: string;
    result: Awaited<ReturnType<typeof plansApi.previewWorkout>>;
  }>();
  const [saving, setSaving] = useState(false);
  const lifetime = useRef<AbortSignal>(undefined);
  useLayoutEffect(() => {
    const abort = new AbortController();
    lifetime.current = abort.signal;
    return () => abort.abort();
  }, []);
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
  const benchmarkAgeDays = editor.expiredSnapshotBenchmarkAgeDays;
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
    const signal = lifetime.current;
    if (!signal || signal.aborted || !canSave || body === undefined) return;
    setSaving(true);
    const response = await plansApi.saveWorkout({
      planId,
      workoutId,
      revision: plan.revision,
      body,
      attemptId,
    });
    if (signal.aborted) return;
    // Mất phản hồi sau khi D1 đã ghi: plan đang lưu mang đúng revision vừa xem trước.
    const reread =
      response.error?.code === 'network' || response.error?.code === 'internal'
        ? await plansApi.get(planId, signal)
        : undefined;
    if (signal.aborted) return;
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
  const fast = run && fastDistance(run);
  const totals = run
    ? [
        ['Thời gian', formatMinutesSeconds(run.durationS)],
        ['Quãng đường', formatPlanKm(run.distanceM)],
        ...(fast === undefined ? [] : [['Chạy nhanh', formatPlanKm(fast)]]),
      ]
    : [];
  const comparisons = preview
    ? [
        [`Km tuần ${formatNumberVi(weekIndex + 1)}`, weekKm(plan), weekKm(preview)],
        ['Thời gian mục tiêu', goalText(plan), goalText(preview)],
      ]
    : [];
  const context = `Tuần ${formatNumberVi(weekIndex + 1)} · ${formatPlanWeekday(form.date)} ${formatPlanDate(form.date)}`;

  return (
    <PlanLayout
      title="Sửa bài tập"
      context={context}
      className="workout-edit-layout"
      back={{ href: planHref, label: 'Lịch plan' }}
      actions={
        <Button
          onClick={() => navigate(planHref)}
          disabled={saving}
          variant="ghost"
          className="workout-edit-mobile-cancel"
        >
          Huỷ
        </Button>
      }
      onLink={onLink}
    >
      <p className="workout-edit-mobile-context m-0 text-subhead text-ink-2">{context}</p>
      <div className="workout-edit-grid">
        <fieldset disabled={saving} aria-label="Nội dung bài tập" className="workout-edit-form">
          <Card as="div" className="workout-edit-fields">
            <Field
              className="workout-edit-field"
              label="Tên bài"
              value={draft.title}
              maxLength={100}
              autoComplete="off"
              error={titleInvalid && 'Nhập tên bài trên một dòng, từ 1 đến 100 ký tự.'}
              onChange={(event) => update({ title: event.currentTarget.value })}
            />
            <SelectField
              className="workout-edit-field"
              label="Ngày"
              value={draft.date}
              disabled={dates.length < 2}
              aria-describedby="workout-dates"
              onChange={(event) => update({ date: event.currentTarget.value })}
            >
              {dates.map((date) => (
                <option key={date} value={date}>
                  {formatPlanWeekday(date)} {shortDate(date)}
                  {outsideScheduleDates.includes(date) ? ' (ngoài lịch tập)' : ''}
                </option>
              ))}
            </SelectField>
            <p id="workout-dates" className="m-0 text-[13px] text-ink-2">
              {dates.length < 2
                ? 'Không còn ngày trống để dời trong cùng tuần và cùng giai đoạn.'
                : 'Chỉ dời được sang ngày còn trống trong cùng tuần và cùng giai đoạn.'}
            </p>
            {draft.date !== form.date &&
              outsideScheduleDates.some((date) => date === draft.date) && (
                <p role="status" className="m-0 text-[13px] font-semibold text-ink">
                  Ngày này không nằm trong lịch tập của bạn. Vẫn dời được; chỉ cần chắc bạn rảnh hôm
                  đó.
                </p>
              )}
          </Card>
          <Card as="div" className="workout-edit-kind">
            <ChipGroup
              label="Loại bài"
              value={draft.kind}
              options={workoutKinds}
              disabled={!stepsEditable}
              onChange={(kind) => update({ kind: kind as WorkoutDraft['kind'] })}
            />
          </Card>
          <WorkoutSteps
            kind={draft.kind}
            steps={draft.steps}
            targets={zoneTargets(preview?.plan ?? plan.plan, run)}
            editable={stepsEditable}
            onChange={(steps) => update({ steps })}
          />
          {!stepsEditable && (
            <p className="m-0 text-sm text-ink-2">
              Plan này chưa có pace từ mốc chạy hoặc chỉ gồm chạy nhẹ, nên chỉ đổi được tên và ngày.
            </p>
          )}
        </fieldset>
        <section aria-label="Kết quả sau khi sửa" className="workout-edit-results">
          {run && (
            <Card title="Tóm tắt" className="workout-edit-card">
              <dl className="workout-edit-totals">
                {totals.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-ink-2">{label}</dt>
                    <dd className="m-0 text-lg font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
              <WorkoutChart segments={run.segments} />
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
              <SourceTag source="app" className="self-start" />
            </Card>
          )}
          <Card title="Xem trước thay đổi" className="workout-edit-card">
            <p className="m-0 text-sm text-ink-2">
              Chỉ đổi bài này. App tính lại pace, km tuần và mục tiêu. Bài đã gửi lên intervals.icu
              được cập nhật theo.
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
          </Card>
          {preview && <PlanWarnings warnings={preview.warnings ?? []} />}
          {check && <PlanCheckResult check={check} />}
        </section>
      </div>
      <StickyActionBar className="workout-edit-bar">
        <p role="status" className="m-0 grow text-sm text-ink-2 empty:hidden">
          {status}
        </p>
        <Button
          onClick={() => navigate(planHref)}
          disabled={saving}
          variant="secondary"
          className="workout-edit-cancel"
        >
          Huỷ
        </Button>
        {mustReload ? (
          <Button onClick={onReload}>Tải lại bài tập</Button>
        ) : (
          <Button disabled={!canSave} onClick={() => void save()}>
            Lưu thay đổi
          </Button>
        )}
      </StickyActionBar>
    </PlanLayout>
  );
}
