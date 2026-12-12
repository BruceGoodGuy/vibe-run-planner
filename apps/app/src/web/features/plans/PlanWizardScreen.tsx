import { PlanNameSchema, type PlanPreview, type ProfilePatch } from '@run-planner/contracts';
import { Button, Card, Field, SourceTag, formatNumberVi } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { ProfileForm, profileApi } from '../profile';
import { plansApi } from './api';
import { raceDistances } from './crazy-format';
import { formatPlanDate, formatPlanKm, formatPlanTime } from './format';
import { PlanLayout, type PlanNavigation } from './PlanLayout';
import { PlanGoalSummary, PlanPhases, PlanWeeks } from './PlanSchedule';

const distances = raceDistances.map(({ value, label }) => ({ distanceM: Number(value), label }));
type Form = 'race' | 'availability' | 'gym';

export function PlanWizardScreen({
  attemptId,
  initialName,
  initialDistance,
  fromData,
  onProfile,
  onCrazy,
  navigate,
  onLink,
}: PlanNavigation & {
  attemptId: string;
  initialName?: string;
  initialDistance?: number;
  fromData: boolean;
  onProfile: (name: string) => void;
  onCrazy: (race: ProfilePatch['race']) => void;
}) {
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof profileApi.get>>>();
  const [name, setName] = useState(initialName ?? '');
  const [step, setStep] = useState<'race' | 'schedule' | 'preview'>(fromData ? 'schedule' : 'race');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState<Partial<Record<Form, boolean>>>({});
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [suggestion, setSuggestion] = useState<'crazy' | 'standard'>();
  const [preview, setPreview] = useState<{ data: PlanPreview; id: string }>();
  const data = profile?.data;
  const savedDistance = data?.saved.race?.distanceM;
  const seed = initialDistance ?? savedDistance;
  const pendingRace =
    !savedDistance || dirty.race || (seed !== savedDistance && dirty.race !== false);
  const pendingEdits = pendingRace || dirty.availability || dirty.gym;

  useEffect(() => {
    const abort = new AbortController();
    void profileApi.get(attemptId, abort.signal).then((value) => {
      if (!abort.signal.aborted) setProfile(value);
    });
    return () => abort.abort();
  }, [attemptId, retry]);

  async function saveProfile(kind: Form, patch: ProfilePatch) {
    if (busy) return 'Đang xử lý yêu cầu khác.';
    setBusy(true);
    if (step === 'preview') setStep(kind === 'race' ? 'race' : 'schedule');
    setPreview(undefined);
    setError('');
    setSuggestion(undefined);
    const result = await profileApi.save(attemptId, patch);
    setBusy(false);
    if (!result.data) return result.error;
    setProfile(result);
    setDirty((previous) => ({ ...previous, [kind]: false }));
  }

  async function review() {
    if (busy || pendingEdits) return;
    const planName = PlanNameSchema.safeParse(name);
    if (!planName.success) {
      setError('Hãy nhập tên plan.');
      setStep('race');
      return;
    }
    if (data?.decision === 'blocked') {
      onProfile(planName.data);
      return;
    }
    setBusy(true);
    setError('');
    setSuggestion(undefined);
    setPreview(undefined);
    const result = await plansApi.preview({ kind: 'normal', name: planName.data }, attemptId);
    setBusy(false);
    if (!result.data) {
      if (result.error.code === 'plan_inputs_unavailable') onProfile(planName.data);
      else {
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
    setStep('preview');
  }

  async function saveDraft() {
    if (!preview || preview.data.kind === 'import' || busy) return;
    setBusy(true);
    setError('');
    const { data: draft, id } = preview;
    const result = await plansApi.save(
      { ...draft.request, saveId: id, revision: draft.revision },
      attemptId,
    );
    setBusy(false);
    if (result.data) navigate(`/plans/${result.data.id}/check`);
    else {
      setError(result.error.message);
      if (
        result.error.code === 'plan_inputs_unavailable' ||
        result.error.code === 'plan_inputs_changed'
      ) {
        setPreview(undefined);
        setStep('schedule');
      }
    }
  }

  function edit(kind: Form) {
    setDirty((previous) => ({ ...previous, [kind]: true }));
    if (step === 'preview') setStep(kind === 'race' ? 'race' : 'schedule');
    setPreview(undefined);
  }

  return (
    <PlanLayout
      title="Tạo plan mới"
      back={{ href: '/plans', label: 'Tất cả plan' }}
      onLink={onLink}
    >
      {!profile && <p role="status">Đang tải dữ liệu lập plan…</p>}
      {profile?.error && (
        <Card as="div">
          <p role="alert" className="m-0 text-err">
            {profile.error}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setProfile(undefined);
              setRetry(retry + 1);
            }}
          >
            Thử lại
          </Button>
        </Card>
      )}
      {data && (
        <div className="grid min-w-0 gap-4 min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Card title="Mục tiêu" className={step === 'race' ? '' : 'hidden min-[900px]:flex'}>
              <Field
                label="Tên plan"
                value={name}
                disabled={busy}
                maxLength={100}
                onChange={(event) => {
                  setName(event.currentTarget.value);
                  if (step === 'preview') setStep('race');
                  setPreview(undefined);
                  setError('');
                  setSuggestion(undefined);
                }}
              />
              <ProfileForm
                kind="race"
                initialValues={data.saved}
                proposedRace={seed ? { distanceM: seed } : undefined}
                distances={distances}
                onDirty={() => edit('race')}
                busy={busy}
                save={(patch) => saveProfile('race', patch)}
              />
              <Button
                className="min-[900px]:hidden"
                disabled={pendingRace || busy}
                onClick={() => setStep('schedule')}
              >
                Tiếp tục đến lịch tuần
              </Button>
            </Card>
            {data.benchmark && (
              <Card title="Mốc hiện tại" aside={<SourceTag source="garmin" />}>
                <p className="m-0 text-sm">
                  {formatPlanKm(data.benchmark.distanceM)} ·{' '}
                  {formatPlanTime(Math.round(data.benchmark.timeS))} ·{' '}
                  {formatPlanDate(data.benchmark.date)}
                </p>
              </Card>
            )}
            <Card
              title="Lịch tuần"
              className={step === 'schedule' ? '' : 'hidden min-[900px]:flex'}
            >
              <details open={!data.saved.availability || undefined}>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
                  Ngày chạy và ngày chạy dài
                </summary>
                <ProfileForm
                  kind="availability"
                  initialValues={data.saved}
                  onDirty={() => edit('availability')}
                  busy={busy}
                  save={(patch) => saveProfile('availability', patch)}
                />
              </details>
              <details open={!data.saved.gym || undefined}>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
                  Lịch gym
                </summary>
                <ProfileForm
                  kind="gym"
                  initialValues={data.saved}
                  onDirty={() => edit('gym')}
                  busy={busy}
                  save={(patch) => saveProfile('gym', patch)}
                />
              </details>
              {pendingEdits && (
                <p className="m-0 text-sm text-ink-2">
                  Lưu xác nhận các mục vừa nhập để xem trước.
                </p>
              )}
              <Button
                variant="ghost"
                className="min-[900px]:hidden"
                onClick={() => setStep('race')}
              >
                Quay lại mục tiêu
              </Button>
              {!preview && (
                <Button disabled={pendingEdits || busy} onClick={() => void review()}>
                  {data.decision === 'blocked' ? 'Kiểm tra dữ liệu lập plan' : 'Xem trước plan'}
                </Button>
              )}
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {error && (
              <p role="alert" className="m-0 rounded-xl bg-err-bg p-3 text-sm text-err">
                {error}
              </p>
            )}
            {suggestion === 'crazy' && (
              <Button variant="secondary" onClick={() => onCrazy(data.saved.race)}>
                Lập plan Crazy
              </Button>
            )}
            {preview && (
              <>
                <PlanGoalSummary plan={preview.data.plan} />
                <PlanPhases plan={preview.data.plan} />
                <PlanWeeks plan={preview.data.plan} today={preview.data.startDate} />
                <Card as="div">
                  {!preview.data.check.approvable && (
                    <p className="m-0 text-sm text-err">Bản nháp có quy tắc Chặn chưa đạt.</p>
                  )}
                  <Button disabled={busy} onClick={() => void saveDraft()}>
                    Lưu bản nháp
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setPreview(undefined);
                      setStep('schedule');
                    }}
                  >
                    Quay lại lịch tuần
                  </Button>
                  <p className="m-0 text-sm text-ink-2">
                    Kích hoạt thủ công sau khi kiểm tra. Chưa hỗ trợ đồng bộ đồng hồ.
                  </p>
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </PlanLayout>
  );
}
