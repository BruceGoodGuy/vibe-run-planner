import { PlanNameSchema, type PlanPreview, type ProfilePatch } from '@run-planner/contracts';
import {
  Button,
  Card,
  Field,
  IconChevronLeft,
  IconClose,
  IconSparkles,
  ListGroup,
  ListRow,
  Spinner,
  StickyActionBar,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useId, useRef, useState } from 'react';
import { ProfileForm, itemNames, profileApi } from '../profile';
import { plansApi } from './api';
import { formatRaceElevation } from '../../lib/race-format';
import { raceDistances, shortDate } from './crazy-format';
import { formatPlanDate, formatPlanWeekday, formatShortWeekday } from './format';
import type { PlanNavigation } from './PlanLayout';
import { PlanGoalSummary, PlanPhases, PlanWeeks } from './PlanSchedule';
import { RuleRow } from './RuleRow';
import { WeekChart } from './SavedPlanSchedule';

const distances = raceDistances.map(({ value, label }) => ({
  distanceM: Number(value),
  label: label === 'HM' ? 'Bán marathon' : label === 'Full' ? 'Marathon' : label,
}));
const steps = ['Mục tiêu', 'Ngày chạy', 'Gym', 'Xem lại'] as const;
const headings = [
  'Bạn đang tập cho cự ly nào?',
  'Bạn chạy được những ngày nào?',
  'Bạn có muốn tập gym không?',
];
const forms = ['race', 'availability', 'gym'] as const;
type Form = (typeof forms)[number];
const shortWeekday = (day: number) => (day === 7 ? 'CN' : `T${day + 1}`);

export function PlanWizardScreen({
  attemptId,
  initialName,
  initialDistance,
  resumeReview,
  onProfile,
  onCrazy,
  navigate,
  onLink,
}: PlanNavigation & {
  attemptId: string;
  initialName?: string;
  initialDistance?: number;
  resumeReview: boolean;
  onProfile: (name: string, distance?: number) => void;
  onCrazy: (race: ProfilePatch['race']) => void;
}) {
  const formId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const changedStep = useRef(false);
  const loadRequest = useRef<AbortController>(null);
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof profileApi.get>>>();
  const [name, setName] = useState(initialName ?? '');
  const [step, setStep] = useState(resumeReview ? 3 : 0);
  const [furthest, setFurthest] = useState(resumeReview ? 3 : 0);
  const [busy, setBusy] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [dirty, setDirty] = useState<Partial<Record<Form, boolean>>>({});
  const [retry, setRetry] = useState(0);
  const [formVersion, setFormVersion] = useState(0);
  const [preferredDistance, setPreferredDistance] = useState(initialDistance);
  const [error, setError] = useState('');
  const [suggestion, setSuggestion] = useState<'crazy' | 'standard'>();
  const [unavailable, setUnavailable] = useState(false);
  const [preview, setPreview] = useState<{ data: PlanPreview; id: string }>();
  const data = profile?.data;
  const race = data?.saved.race;
  const availability = data?.saved.availability;
  const gym = data?.saved.gym;
  const seed = preferredDistance ?? race?.distanceM;
  const pending = forms.findIndex((kind) => dirty[kind] || !data?.saved[kind]);

  useEffect(() => {
    const abort = new AbortController();
    loadRequest.current = abort;
    void profileApi.get(attemptId, abort.signal).then((value) => {
      if (abort.signal.aborted) return;
      if (retry > 0 && value.data) {
        setFormVersion(retry);
        setPreferredDistance(undefined);
      }
      if (retry > 0) setBusy(false);
      setProfile(value);
    });
    return () => abort.abort();
  }, [attemptId, retry]);

  useEffect(() => {
    if (changedStep.current) {
      (heading.current ?? title.current)?.focus({ preventScroll: true });
      changedStep.current = false;
    }
  }, [step]);

  // Khoá form tới khi có hồ sơ mới, để lượt tải không đè lên thay đổi vừa lưu.
  function reload() {
    setBusy(true);
    setRetry((value) => value + 1);
  }

  function goTo(next: number) {
    if (next === step) return;
    changedStep.current = true;
    window.scrollTo(0, 0);
    setStep(next);
    setFurthest((value) => Math.max(value, next));
    setError('');
    setSuggestion(undefined);
  }

  function edit(kind?: Form) {
    if (kind) setDirty((previous) => ({ ...previous, [kind]: true }));
    setPreview(undefined);
    setError('');
    setUnavailable(false);
    setSuggestion(undefined);
  }

  async function saveProfile(kind: Form, patch: ProfilePatch) {
    if (busy) return 'Đang xử lý yêu cầu khác.';
    if (kind === 'race') {
      const planName = PlanNameSchema.safeParse(name);
      if (!planName.success) return 'Hãy nhập tên plan.';
      setName(planName.data);
    }
    if (dirty[kind] || !data?.saved[kind] || (kind === 'race' && seed !== race?.distanceM)) {
      setBusy(true);
      const signal = loadRequest.current?.signal;
      const result = await profileApi.save(attemptId, patch);
      if (signal?.aborted) return;
      setBusy(false);
      if (!result.data) return result.error;
      setProfile(result);
      setDirty((previous) => ({ ...previous, [kind]: false }));
      setPreview(undefined);
      setUnavailable(false);
    }
    goTo(step + 1);
  }

  const blocked = data?.decision === 'blocked' || unavailable;
  const missing =
    data?.requiredItems.filter(
      ({ status, code }) =>
        status !== 'ok' &&
        code !== 'benchmark' &&
        (code !== 'heart_rate' || data.advisory !== 'CONSULT_DOCTOR'),
    ) ?? [];

  async function review() {
    if (busy || !data) return;
    if (pending !== -1) {
      goTo(pending);
      return;
    }
    const planName = PlanNameSchema.safeParse(name);
    if (!planName.success) {
      goTo(0);
      setError('Hãy nhập tên plan.');
      return;
    }
    if (blocked) {
      onProfile(planName.data, race?.distanceM);
      return;
    }
    setBusy(true);
    setCalculating(true);
    setError('');
    setSuggestion(undefined);
    const signal = loadRequest.current?.signal;
    const result = await plansApi.preview({ kind: 'normal', name: planName.data }, attemptId);
    if (signal?.aborted) return;
    setBusy(false);
    setCalculating(false);
    if (!result.data) {
      if (result.error.code === 'plan_inputs_unavailable') {
        setUnavailable(true);
        reload();
      } else {
        setSuggestion(result.error.suggestion);
        setError(
          result.error.maximumDays
            ? `Chọn ngày race trong vòng ${formatNumberVi(result.error.maximumDays)} ngày để lưu plan.`
            : result.error.minimumWeeks
              ? `Cự ly này cần ít nhất ${formatNumberVi(result.error.minimumWeeks)} tuần cho plan thường.`
              : result.error.message,
        );
      }
      return;
    }
    setPreview({ data: result.data, id: crypto.randomUUID() });
  }

  async function saveDraft() {
    if (!preview || preview.data.kind === 'import' || busy) return;
    setBusy(true);
    setError('');
    const { data: draft, id } = preview;
    const signal = loadRequest.current?.signal;
    const result = await plansApi.save(
      { ...draft.request, saveId: id, revision: draft.revision },
      attemptId,
    );
    if (signal?.aborted) return;
    setBusy(false);
    if (result.data) navigate(`/plans/${result.data.id}/check`);
    else {
      setError(result.error.message);
      if (
        result.error.code === 'plan_inputs_unavailable' ||
        result.error.code === 'plan_inputs_changed'
      ) {
        setPreview(undefined);
        setUnavailable(result.error.code === 'plan_inputs_unavailable');
        reload();
      }
    }
  }

  const action =
    step < 3
      ? 'Tiếp tục'
      : preview
        ? 'Lưu bản nháp'
        : blocked
          ? 'Kiểm tra dữ liệu lập plan'
          : 'Xem trước plan';

  return (
    <main className="plan-layout min-h-[100dvh] w-full gap-0! p-0! tabular-nums">
      <header className="sticky top-0 z-10 bg-sticky pt-[env(safe-area-inset-top)] backdrop-blur-md min-[900px]:static min-[900px]:bg-transparent min-[900px]:px-10 min-[900px]:pt-8">
        <div className="relative flex min-h-14 items-center justify-center px-4 min-[900px]:justify-between">
          <div className="absolute inset-s-1 min-[900px]:hidden">
            {step === 0 ? (
              <Button
                href="/plans"
                variant="ghost"
                onClick={onLink}
                disabled={busy}
                icon={<IconClose size={18} />}
              >
                Huỷ
              </Button>
            ) : (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => goTo(step - 1)}
                icon={<IconChevronLeft size={18} />}
              >
                {steps[step - 1]}
              </Button>
            )}
          </div>
          <div className="text-center min-[900px]:text-left">
            <h1
              tabIndex={-1}
              ref={title}
              aria-label={step === 3 ? 'Xem lại plan' : 'Tạo plan mới'}
              className="m-0 text-headline font-bold min-[900px]:text-large-title"
            >
              <span className="min-[900px]:hidden">{step === 3 ? 'Xem lại' : 'Tạo plan'}</span>
              <span className="max-[899px]:hidden">Tạo plan mới</span>
            </h1>
            <p className="m-0 text-footnote text-ink-2">Bước {step + 1}/4</p>
          </div>
          <Button
            href="/plans"
            variant="secondary"
            onClick={onLink}
            disabled={busy}
            icon={<IconClose size={18} />}
            className="max-[899px]:hidden"
          >
            Đóng
          </Button>
        </div>
        <div aria-hidden="true" className="grid h-1 grid-cols-4 bg-track min-[900px]:hidden">
          {steps.map((label, index) => (
            <span key={label} className={index <= step ? 'bg-cobalt' : ''} />
          ))}
        </div>
      </header>
      <div className="grid min-w-0 grow content-start gap-4 px-4 pt-3 pb-4 min-[900px]:grid-cols-[9rem_minmax(0,1fr)] min-[900px]:gap-6 min-[900px]:px-10 min-[900px]:pt-6 min-[1200px]:grid-cols-[minmax(9rem,1fr)_minmax(0,4fr)]">
        <ol
          aria-label="Các bước tạo plan"
          className="m-0 hidden list-none space-y-1 p-0 min-[900px]:block"
        >
          {steps.map((label, index) => (
            <li key={label}>
              <Button
                variant="ghost"
                disabled={busy || index > furthest}
                aria-current={index === step ? 'step' : undefined}
                className={`w-full justify-start! gap-3 px-2! text-ink! ${index === step ? 'bg-card!' : ''}`}
                onClick={() => goTo(index)}
              >
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full text-footnote ${index === step ? 'bg-cobalt text-on-tint' : index < step ? 'bg-good-bg text-good' : 'bg-track text-ink-2'}`}
                >
                  {index + 1}
                </span>
                <span className="text-left text-subhead">{label}</span>
              </Button>
            </li>
          ))}
        </ol>
        <div className="grid min-w-0 content-start gap-4">
          {!profile && <p role="status">Đang tải dữ liệu lập plan…</p>}
          {profile?.error && !data && (
            <Card as="div">
              <p role="alert" className="m-0 text-err">
                {profile.error}
              </p>
              <Button variant="secondary" onClick={() => reload()}>
                Thử lại
              </Button>
            </Card>
          )}
          {data && (
            <>
              {calculating && (
                <div className="grid justify-items-center gap-5 pt-[min(18vh,10rem)] pb-10">
                  <span className="grid size-24 place-items-center rounded-full bg-data-50 text-cobalt">
                    <IconSparkles size={42} />
                  </span>
                  <p role="status" className="m-0 text-title-1 font-bold">
                    Đang xếp plan cho bạn
                  </p>
                  <span aria-hidden="true">
                    <Spinner label="" />
                  </span>
                </div>
              )}
              <div hidden={calculating} className="min-w-0">
                {step < 3 && (
                  <h2 className="mb-4 mt-0 text-title-1 font-bold" ref={heading} tabIndex={-1}>
                    {headings[step]}
                  </h2>
                )}
                {forms.map((kind, index) => (
                  <div
                    hidden={index !== step}
                    key={`${formVersion}:${kind}`}
                    className="min-w-0 min-[900px]:rounded-[20px] min-[900px]:bg-card min-[900px]:p-6"
                  >
                    <ProfileForm
                      kind={kind}
                      initialValues={data.saved}
                      proposedRace={seed ? { distanceM: seed } : undefined}
                      distances={distances}
                      busy={busy}
                      formId={index === step ? formId : undefined}
                      onDirty={() => edit(kind)}
                      save={(patch) => saveProfile(kind, patch)}
                    >
                      {kind === 'race' && (
                        <Field
                          label="Tên plan"
                          value={name}
                          maxLength={100}
                          required
                          onChange={(event) => {
                            event.stopPropagation();
                            setName(event.currentTarget.value);
                            edit();
                          }}
                        />
                      )}
                    </ProfileForm>
                  </div>
                ))}
                {step === 3 && (
                  <div
                    className={`grid min-w-0 items-start gap-4 ${preview ? 'min-[1200px]:grid-cols-[minmax(0,1fr)_minmax(17rem,0.75fr)]' : ''}`}
                  >
                    <div className="contents min-[1200px]:grid min-w-0 gap-4">
                      <h2
                        ref={heading}
                        tabIndex={-1}
                        className="m-0 text-title-1 font-bold wrap-anywhere"
                      >
                        {name.trim() || 'Xem lại lựa chọn'}
                      </h2>
                      <ListGroup className="order-2">
                        <ListRow
                          title="Cự ly"
                          value={
                            race &&
                            (distances.find(({ distanceM }) => distanceM === race.distanceM)
                              ?.label ??
                              `${formatNumberVi(race.distanceM / 1000, 1)} km`)
                          }
                          onClick={() => goTo(0)}
                          disabled={busy}
                        />
                        <ListRow
                          title="Ngày race"
                          value={
                            race && (
                              <span className="whitespace-nowrap">
                                <span className="sr-only">
                                  {formatPlanWeekday(race.date, true)} {formatPlanDate(race.date)}
                                </span>
                                <span aria-hidden="true">
                                  {formatShortWeekday(race.date)} {shortDate(race.date)}
                                </span>
                              </span>
                            )
                          }
                          description={race && `${race.startTime} · ${formatRaceElevation(race)}`}
                          onClick={() => goTo(0)}
                          disabled={busy}
                        />
                        <ListRow
                          title="Ngày chạy"
                          value={availability?.days
                            .map(({ weekday }) => shortWeekday(weekday))
                            .join(', ')}
                          description={
                            availability && (
                              <>
                                {availability.days
                                  .map(
                                    ({ weekday, maxMinutes }) =>
                                      `${shortWeekday(weekday)} ${formatNumberVi(maxMinutes)} phút`,
                                  )
                                  .join(' · ')}
                                <br />
                                Chạy dài {shortWeekday(availability.longRunWeekday)}
                              </>
                            )
                          }
                          onClick={() => goTo(1)}
                          disabled={busy}
                        />
                        <ListRow
                          title="Gym"
                          description={
                            gym &&
                            (gym.legWeekdays.length || gym.upperWeekdays.length
                              ? [
                                  gym.legWeekdays.length &&
                                    `Chân: ${gym.legWeekdays.map(shortWeekday).join(', ')}`,
                                  gym.upperWeekdays.length &&
                                    `Thân trên: ${gym.upperWeekdays.map(shortWeekday).join(', ')}`,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')
                              : 'Không tập')
                          }
                          onClick={() => goTo(2)}
                          disabled={busy}
                        />
                      </ListGroup>
                      {blocked && (
                        <Card
                          title="Cần bổ sung dữ liệu lập plan"
                          className="order-3 bg-warn-bg! text-warn"
                        >
                          <p className="m-0 text-subhead">
                            {missing.length > 0
                              ? missing.map(({ code }) => itemNames[code]).join(', ')
                              : 'Kiểm tra lại dữ liệu của lượt lập plan này.'}
                          </p>
                        </Card>
                      )}
                      {preview && (
                        <div className="order-4 grid min-w-0 gap-4">
                          <PlanGoalSummary plan={preview.data.plan} />
                          <PlanPhases plan={preview.data.plan} />
                          <PlanWeeks plan={preview.data.plan} compact />
                          {preview.data.check.results.some(({ status }) => status === 'fail') && (
                            <Card title="Quy tắc chưa đạt">
                              <ul role="list" className="m-0 p-0">
                                {preview.data.check.results
                                  .filter(({ status }) => status === 'fail')
                                  .map((rule) => (
                                    <RuleRow key={rule.code} rule={rule} />
                                  ))}
                              </ul>
                            </Card>
                          )}
                          <p className="m-0 text-footnote text-ink-2">
                            Kích hoạt thủ công sau khi kiểm tra.
                          </p>
                        </div>
                      )}
                    </div>
                    {preview && (
                      <section aria-label="Xem trước plan" className="order-1 min-w-0">
                        <WeekChart plan={preview.data.plan} />
                      </section>
                    )}
                  </div>
                )}
                {error && (
                  <p role="alert" className="mt-4 rounded-xl bg-err-bg p-3 text-sm text-err">
                    {error}
                  </p>
                )}
                {suggestion === 'crazy' && (
                  <>
                    <Button
                      variant="secondary"
                      disabled={profile?.data?.planMode === 'basic'}
                      aria-describedby={
                        profile?.data?.planMode === 'basic' ? 'crazy-needs-advanced' : undefined
                      }
                      onClick={() => onCrazy(race)}
                    >
                      Lập plan Crazy
                    </Button>
                    {profile?.data?.planMode === 'basic' && (
                      <p id="crazy-needs-advanced" className="m-0 text-footnote text-ink-2">
                        Cần dữ liệu Nâng cao.
                      </p>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {data && !calculating && (
        <StickyActionBar className="z-[2] flex-row! items-center justify-end px-4! max-[899px]:pb-[max(34px,env(safe-area-inset-bottom))]! min-[900px]:px-10!">
          {step > 0 && (
            <Button
              variant="secondary"
              className="max-[899px]:hidden"
              disabled={busy}
              onClick={() => goTo(step - 1)}
            >
              Quay lại
            </Button>
          )}
          {step < 3 ? (
            <Button type="submit" form={formId} disabled={busy} className="max-[899px]:w-full">
              {action}
            </Button>
          ) : (
            <Button
              disabled={busy}
              className="max-[899px]:w-full"
              onClick={() => void (preview ? saveDraft() : review())}
            >
              {action}
            </Button>
          )}
        </StickyActionBar>
      )}
    </main>
  );
}
