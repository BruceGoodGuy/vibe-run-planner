import { WeekRescheduleSchema, type WeekEditor } from '@run-planner/contracts';
import { Button, Card, Chip, StickyActionBar, formatNumberVi } from '@run-planner/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { plansApi } from './api';
import { shortDate, workoutLabel } from './crazy-format';
import { formatPlanWeekday } from './format';
import { PlanCheckResult } from './PlanCheckScreen';
import { PlanLayout, type PlanNavigation } from './PlanLayout';
import { PlanWarnings } from './PlanWarnings';
import { ruleText } from './rule-text';

const PREVIEW_DELAY_MS = 500;

type Props = PlanNavigation & {
  planId: string;
  weekStart: string;
  attemptId?: string;
};

const reasonText: Record<NonNullable<WeekEditor['days'][number]['reason']>, string> = {
  past: 'Đã qua',
  benchmark: 'Ngày của mốc thành tích',
};

/** Màn đổi lịch tuần (T19): dời bài bằng ↑ ↓ hoặc chọn ngày đích, đánh dấu ngày bận. */
export function RescheduleWeekScreen(props: Props) {
  const { planId, weekStart, onLink } = props;
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof plansApi.week>>>();
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void plansApi.week(planId, weekStart, abort.signal).then((response) => {
      if (!abort.signal.aborted) setLoaded(response);
    });
    return () => abort.abort();
  }, [planId, weekStart, reload]);

  if (loaded?.data)
    return (
      <RescheduleForm
        key={loaded.data.plan.revision}
        {...props}
        editor={loaded.data}
        onReload={() => {
          setLoaded(undefined);
          setReload((value) => value + 1);
        }}
      />
    );
  return (
    <PlanLayout
      title="Đổi lịch tuần"
      back={{ href: `/plans/${planId}`, label: 'Lịch plan' }}
      onLink={onLink}
    >
      {loaded ? (
        <Card as="div">
          <p role="alert" className="m-0 text-err">
            {loaded.error.message}
          </p>
          <Button variant="secondary" onClick={() => setReload((value) => value + 1)}>
            Thử lại
          </Button>
        </Card>
      ) : (
        <p role="status">Đang tải lịch tuần…</p>
      )}
    </PlanLayout>
  );
}

type Placement = Readonly<Record<string, string>>;

function RescheduleForm({
  editor,
  planId,
  weekStart,
  attemptId,
  navigate,
  onLink,
  onReload,
}: Props & { editor: WeekEditor; onReload: () => void }) {
  const { plan, days } = editor;
  const planHref = `/plans/${planId}`;
  const runs = plan.plan.weeks.flatMap(({ workouts }) => workouts);
  const start: Placement = Object.fromEntries(
    days.flatMap(({ date, workout }) => (workout ? [[workout.id, date]] : [])),
  );
  const info = Object.fromEntries(
    days.flatMap(({ date, workout }) => {
      const run = runs.find((item) => item.date === date);
      return workout && run
        ? [
            [
              workout.id,
              { title: run.title ?? workoutLabel[run.purpose], locked: workout.locked, run },
            ],
          ]
        : [];
    }),
  );
  const [history, setHistory] = useState<Placement[]>([]);
  const placement = history.at(-1) ?? start;
  const [busy, setBusy] = useState<readonly string[]>([]);
  const [picked, setPicked] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const [outcome, setOutcome] = useState<{
    body: string;
    result: Awaited<ReturnType<typeof plansApi.previewWeek>>;
  }>();
  const lifetime = useRef<AbortSignal>(undefined);
  useLayoutEffect(() => {
    const abort = new AbortController();
    lifetime.current = abort.signal;
    return () => abort.abort();
  }, []);

  const byDate = new Map(Object.entries(placement).map(([id, date]) => [date, id]));
  const moves = Object.entries(placement)
    .filter(([id, date]) => start[id] !== date)
    .map(([workoutId, date]) => ({ workoutId, date }));
  const body = moves.length ? JSON.stringify(WeekRescheduleSchema.parse({ moves })) : undefined;
  const result = body && outcome?.body === body ? outcome.result : undefined;
  const preview = result?.data;
  const error = result?.error;
  const check = error?.check ?? preview?.check;
  const blocked =
    check?.results.filter(({ severity, status }) => severity === 'block' && status === 'fail') ??
    [];
  const canSave = !saving && !!preview?.check.approvable;
  const mustReload = error?.code === 'stale_revision' || error?.code === 'plan_conflict';

  useEffect(() => {
    if (!body) return;
    const abort = new AbortController();
    const request = { planId, weekStart, revision: plan.revision, body, attemptId };
    const timer = window.setTimeout(() => {
      void plansApi.previewWeek(request, abort.signal).then((response) => {
        if (!abort.signal.aborted) setOutcome({ body, result: response });
      });
    }, PREVIEW_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [body, planId, weekStart, plan.revision, attemptId, retry]);

  const dayOf = (date: string) => days.find((day) => day.date === date);
  /** Ngày `to` nhận được bài `id` không: cùng giai đoạn, bài ở đó không bị khoá (T78: kể cả ngày ngoài lịch tập). */
  function canMove(id: string, to: string | undefined) {
    const from = dayOf(placement[id] ?? '');
    const target = to ? dayOf(to) : undefined;
    if (!from || !target || info[id]?.locked || target.date === from.date) return false;
    if (target.reason !== null || target.period !== from.period) return false;
    const other = byDate.get(target.date);
    return !other || !info[other]?.locked;
  }
  function move(id: string, to: string) {
    if (!canMove(id, to)) return;
    const next: Record<string, string> = { ...placement };
    const other = byDate.get(to);
    if (other) next[other] = placement[id]!;
    next[id] = to;
    setHistory((value) => [...value, next]);
    setPicked(undefined);
  }

  async function save() {
    const signal = lifetime.current;
    if (!signal || signal.aborted || !canSave || !body) return;
    setSaving(true);
    const response = await plansApi.saveWeek({
      planId,
      weekStart,
      revision: plan.revision,
      body,
      attemptId,
    });
    if (signal.aborted) return;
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
    setOutcome({ body, result: { error: response.error } });
  }

  const warnings = [
    ...busy.flatMap((date) => {
      const id = byDate.get(date);
      return id
        ? [
            `${formatPlanWeekday(date, true)} đang bận nhưng vẫn có bài ${info[id]?.title}. Hãy dời bài sang ngày khác.`,
          ]
        : [];
    }),
    // T78: dời bài sang ngày ngoài lịch tập được, nhưng nhắc người dùng.
    ...moves.flatMap(({ workoutId, date }) =>
      dayOf(date)?.outsideSchedule
        ? [
            `${formatPlanWeekday(date, true)} không nằm trong lịch tập của bạn. Bài ${info[workoutId]?.title} vẫn dời sang được; chỉ cần chắc bạn rảnh hôm đó.`,
          ]
        : [],
    ),
  ];
  const active = plan.status === 'active';
  const status = saving
    ? 'Đang lưu lịch tuần…'
    : !moves.length
      ? 'Chưa có thay đổi'
      : error
        ? null
        : !preview
          ? 'Đang kiểm tra lịch…'
          : preview.check.approvable
            ? `${formatNumberVi(moves.length)} bài đổi ngày${active ? ' · bài trên đồng hồ sẽ cập nhật theo' : ''}`
            : null;
  const context = `Tuần ${formatNumberVi(editor.weekNumber)} · ${shortDate(editor.weekStart)}–${shortDate(editor.weekEnd)}`;

  return (
    <PlanLayout
      title="Đổi lịch tuần"
      context={context}
      back={{ href: planHref, label: 'Lịch plan' }}
      actions={
        <Button
          variant="ghost"
          disabled={!history.length || saving}
          onClick={() => {
            setHistory((value) => value.slice(0, -1));
            setPicked(undefined);
          }}
        >
          Hoàn tác
        </Button>
      }
      onLink={onLink}
    >
      <p className="m-0 text-subhead text-ink-2" aria-live="polite">
        {picked
          ? 'Chọn ngày muốn chuyển bài tới. Ngày đã có bài sẽ được đổi chỗ.'
          : 'Bấm ↑ ↓ để dời từng ngày, hoặc bấm Dời rồi chọn ngày đích. Đánh dấu ngày bận để app cảnh báo.'}
      </p>
      <fieldset disabled={saving} className="m-0 grid min-w-0 gap-2 border-0 p-0">
        <legend className="sr-only">Các ngày trong tuần</legend>
        <ul role="list" className="m-0 grid list-none gap-2 p-0">
          {days.map((day, index) => {
            const id = byDate.get(day.date);
            const workout = id ? info[id] : undefined;
            const name = formatPlanWeekday(day.date, true);
            const isBusy = busy.includes(day.date);
            const target = picked && canMove(picked, day.date);
            return (
              <li
                key={day.date}
                className={`grid gap-2 rounded-2xl border border-hairline p-3 ${isBusy ? 'bg-subtle' : 'bg-card'}`}
              >
                <div className="flex items-center gap-2">
                  <span className="grow text-headline font-semibold">
                    {formatPlanWeekday(day.date)} {shortDate(day.date)}
                  </span>
                  {day.reason ? (
                    <span className="text-footnote text-ink-2">{reasonText[day.reason]}</span>
                  ) : (
                    day.outsideSchedule && (
                      <span className="text-footnote text-ink-2">Ngoài lịch tập</span>
                    )
                  )}
                  {day.reason !== 'past' && (
                    <Chip
                      type="checkbox"
                      tone="ink"
                      checked={isBusy}
                      aria-label={`${name} bận`}
                      onChange={() =>
                        setBusy((value) =>
                          isBusy ? value.filter((date) => date !== day.date) : [...value, day.date],
                        )
                      }
                    >
                      Bận
                    </Chip>
                  )}
                </div>
                {workout && id && (
                  <div
                    className={`flex items-center gap-2 rounded-xl p-2 ${picked === id ? 'bg-data-50 outline-2 outline-cobalt' : 'bg-subtle'}`}
                  >
                    <span className="min-w-0 grow">
                      <span className="block wrap-anywhere font-semibold">{workout.title}</span>
                      <span className="text-footnote text-ink-2">
                        {workoutLabel[workout.run.purpose]}
                        {workout.locked && ' · Không dời được'}
                      </span>
                    </span>
                    {!workout.locked && (
                      <>
                        <Button
                          variant="secondary"
                          className="min-w-11 px-0"
                          aria-label={`Dời ${workout.title} lên ngày trước`}
                          disabled={!canMove(id, days[index - 1]?.date)}
                          onClick={() => move(id, days[index - 1]!.date)}
                        >
                          <span aria-hidden="true">↑</span>
                        </Button>
                        <Button
                          variant="secondary"
                          className="min-w-11 px-0"
                          aria-label={`Dời ${workout.title} xuống ngày sau`}
                          disabled={!canMove(id, days[index + 1]?.date)}
                          onClick={() => move(id, days[index + 1]!.date)}
                        >
                          <span aria-hidden="true">↓</span>
                        </Button>
                        <Button
                          variant={picked === id ? 'primary' : 'secondary'}
                          aria-pressed={picked === id}
                          aria-label={
                            picked === id ? `Huỷ dời ${workout.title}` : `Dời ${workout.title}`
                          }
                          onClick={() => setPicked(picked === id ? undefined : id)}
                        >
                          {picked === id ? 'Huỷ' : 'Dời'}
                        </Button>
                      </>
                    )}
                  </div>
                )}
                {target && picked && (
                  <Button variant="secondary" fullWidth onClick={() => move(picked, day.date)}>
                    {id ? `Đổi chỗ với bài ${workout?.title}` : `Chuyển vào ${name}`}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
      {warnings.length > 0 && (
        <Card as="div" title="Lưu ý">
          <ul className="m-0 grid gap-1 pl-5 text-sm">
            {warnings.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </Card>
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
              {error?.issues?.map(({ message }, i) => (
                <li key={i}>{message}</li>
              ))}
            </ul>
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
        </div>
      )}
      {preview && <PlanWarnings warnings={preview.warnings ?? []} />}
      {check && moves.length > 0 && <PlanCheckResult check={check} />}
      <StickyActionBar>
        <p role="status" className="m-0 grow text-sm text-ink-2 empty:hidden">
          {status}
        </p>
        {mustReload ? (
          <Button onClick={onReload}>Tải lại lịch tuần</Button>
        ) : (
          <Button disabled={!canSave} onClick={() => void save()}>
            {active ? 'Lưu và cập nhật đồng hồ' : 'Lưu thay đổi'}
          </Button>
        )}
      </StickyActionBar>
    </PlanLayout>
  );
}
