import type { PlanDetail, PlanWorkout } from '@run-planner/contracts';
import { Button, Card, Pill } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { plansApi } from './api';
import { formatPlanDate, formatPlanKm, formatPlanWeekday } from './format';
import { PlanCheckResult } from './PlanCheckScreen';
import { PlanLayout, type PlanNavigation } from './PlanLayout';
import { PlanGoalSummary, PlanPhases, PlanRace, PlanWeeks, PlanZones } from './PlanSchedule';
import { PlanWarnings } from './PlanWarnings';

const statusLabels = { draft: 'Bản nháp', active: 'Đang áp dụng', archived: 'Lưu trữ' } as const;

export function SavedPlanScreen({
  id,
  checking,
  onReview,
  navigate,
  onLink,
}: PlanNavigation & { id: string; checking: boolean; onReview: (draft: PlanDetail) => void }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof plansApi.get>>>();
  const [retry, setRetry] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<Awaited<ReturnType<typeof plansApi.activate>>['error']>();
  const href = `/plans/${id}`;
  const draft = result?.data;
  const check = failure?.check ?? draft?.check;
  const needsReview = failure?.code === 'plan_inputs_changed' || failure?.code === 'plan_blocked';

  useEffect(() => {
    const abort = new AbortController();
    void plansApi.get(id, abort.signal).then((data) => {
      if (!abort.signal.aborted) setResult(data);
    });
    return () => abort.abort();
  }, [id, retry]);

  async function activate() {
    if (!draft || working || !check?.approvable || needsReview) return;
    if (draft.active && !confirmed) {
      setConfirmed(true);
      return;
    }
    setWorking(true);
    setFailure(undefined);
    const response = await plansApi.activate(draft);
    // Xác minh trạng thái sau khi mất phản hồi. Lệnh kích hoạt thứ hai sẽ
    // bị CAS từ chối nếu lệnh trước đã áp dụng.
    const reread =
      response.error?.code === 'network' || response.error?.code === 'internal'
        ? await plansApi.get(id)
        : undefined;
    if (response.data || reread?.data?.status === 'active') {
      navigate(href);
      return;
    }
    setWorking(false);
    setConfirmed(false);
    setFailure(response.error);
  }

  function editLink({ date, purpose }: PlanWorkout) {
    const item = draft?.workouts.find((run) => run.date === date);
    if (
      !draft ||
      !item ||
      draft.status === 'archived' ||
      date < draft.today ||
      purpose === 'benchmark_test'
    )
      return null;
    return (
      <Button
        variant="ghost"
        className="-ml-3"
        href={`${href}/workouts/${item.id}/edit`}
        aria-label={`Sửa bài ${formatPlanWeekday(date)} ${formatPlanDate(date)}`}
        onClick={onLink}
      >
        Sửa bài
      </Button>
    );
  }

  function reload() {
    setResult(undefined);
    setFailure(undefined);
    setConfirmed(false);
    setRetry((value) => value + 1);
  }

  return (
    <PlanLayout
      title={checking ? 'Kiểm tra plan' : (draft?.request.name ?? 'Plan')}
      onLink={onLink}
      back={checking ? { href, label: 'Lịch plan' } : { href: '/plans', label: 'Tất cả plan' }}
      context={
        draft &&
        (checking
          ? draft.request.name
          : `${formatPlanDate(draft.startDate)} → race ${formatPlanDate(draft.plan.race.date)} · ${formatPlanKm(draft.plan.race.distanceM)}`)
      }
      actions={
        draft &&
        !checking && (
          <div className="flex flex-wrap gap-2">
            <Button
              href={href + '/check'}
              onClick={onLink}
              variant={draft.status === 'draft' ? 'primary' : 'secondary'}
            >
              Kiểm tra plan
            </Button>
            {draft.status === 'draft' && draft.kind === 'import' && (
              <Button href={`/plans/import?draft=${draft.id}`} onClick={onLink} variant="secondary">
                Xem lại bản nháp
              </Button>
            )}
          </div>
        )
      }
    >
      {!result && <p role="status">Đang tải plan…</p>}
      {result?.error && (
        <Card as="div">
          <p role="alert" className="m-0 text-err">
            {result.error.message}
          </p>
          <Button variant="secondary" onClick={reload}>
            Thử lại
          </Button>
        </Card>
      )}
      {draft && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={draft.status === 'active' ? 'good' : 'neutral'}>
              {statusLabels[draft.status]}
            </Pill>
            <span className="text-sm text-ink-2">Chưa hỗ trợ đồng bộ đồng hồ</span>
          </div>
          {checking && check ? (
            <>
              {failure && (
                <p role="alert" className="m-0 rounded-xl bg-err-bg p-3 text-sm text-err">
                  {failure.message}
                </p>
              )}
              <PlanWarnings warnings={draft.warnings ?? []} />
              <PlanCheckResult check={check} />
              {draft.status === 'draft' && (
                <Card title="Kích hoạt thủ công">
                  {confirmed && draft.active && (
                    <p role="status" className="m-0 text-sm">
                      Plan “{draft.active.name}” sẽ chuyển vào Lưu trữ khi bạn kích hoạt “
                      {draft.request.name}”.
                    </p>
                  )}
                  {!check.approvable || needsReview ? (
                    <>
                      <p className="m-0 text-sm text-err">
                        Hãy xem lại bản nháp và các mục dữ liệu trước khi kích hoạt.
                      </p>
                      <Button onClick={() => onReview(draft)}>Xem lại bản nháp</Button>
                    </>
                  ) : failure?.code === 'plan_conflict' || failure?.code === 'stale_revision' ? (
                    <Button onClick={reload}>Tải lại plan</Button>
                  ) : (
                    <Button disabled={working} onClick={() => void activate()}>
                      {confirmed ? 'Xác nhận thay plan đang áp dụng' : 'Kích hoạt plan'}
                    </Button>
                  )}
                  {confirmed && (
                    <Button
                      variant="secondary"
                      disabled={working}
                      onClick={() => setConfirmed(false)}
                    >
                      Huỷ
                    </Button>
                  )}
                </Card>
              )}
            </>
          ) : (
            <>
              <PlanPhases plan={draft.plan} />
              <PlanZones plan={draft.plan} />
              <PlanWeeks plan={draft.plan} today={draft.today} editLink={editLink} />
              <PlanRace plan={draft.plan} />
              <PlanGoalSummary
                plan={draft.plan}
                selectedTier={draft.kind === 'crazy' ? draft.request.goalTier : undefined}
              />
            </>
          )}
        </>
      )}
    </PlanLayout>
  );
}
