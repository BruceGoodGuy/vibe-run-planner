import type { PlanDetail, PlanWorkout } from '@run-planner/contracts';
import {
  Button,
  Card,
  ConfirmDialog,
  IconButton,
  Pill,
  Popover,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useRef, useState } from 'react';
import { plansApi } from './api';
import { formatPlanDate, formatPlanKm, formatPlanWeekday, planDaysRemaining } from './format';
import { PlanCheckResult } from './PlanCheckScreen';
import { PlanLayout, type PlanNavigation } from './PlanLayout';
import { PlanWarnings } from './PlanWarnings';
import { SavedPlanSchedule } from './SavedPlanSchedule';
import { WorkoutPushStatus } from './WorkoutPushStatus';

const statusLabels = { draft: 'Bản nháp', active: 'Đang áp dụng', archived: 'Lưu trữ' } as const;

export function SavedPlanScreen({
  id,
  checking,
  onReview,
  onActivated,
  onDeleted,
  navigate,
  onLink,
}: PlanNavigation & {
  id: string;
  checking: boolean;
  onReview: (draft: PlanDetail) => void;
  onActivated?: () => void;
  onDeleted?: () => void;
}) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof plansApi.get>>>();
  const [retry, setRetry] = useState(0);
  const [working, setWorking] = useState(false);
  const activating = useRef(false);
  const lifetime = useRef<AbortSignal>(undefined);
  const [failure, setFailure] = useState<Awaited<ReturnType<typeof plansApi.activate>>['error']>();
  const href = `/plans/${id}`;
  const draft = result?.data;
  const check = failure?.check ?? draft?.check;
  const needsReview = failure?.code === 'plan_inputs_changed' || failure?.code === 'plan_blocked';
  const days = draft ? planDaysRemaining(draft) : undefined;
  const dates =
    draft &&
    `${formatPlanDate(draft.startDate)} → race ${formatPlanWeekday(draft.plan.race.date)} ${formatPlanDate(draft.plan.race.date)} · ${formatPlanKm(draft.plan.race.distanceM)}${days !== undefined && days >= 0 ? ` · còn ${formatNumberVi(days)} ngày` : ''}`;

  useEffect(() => {
    const abort = new AbortController();
    lifetime.current = abort.signal;
    void plansApi.get(id, abort.signal).then((data) => {
      if (!abort.signal.aborted) setResult(data);
    });
    return () => abort.abort();
  }, [id, retry]);

  async function activate() {
    const signal = lifetime.current;
    if (!signal || !draft || activating.current || !check?.approvable || needsReview) return;
    activating.current = true;
    setWorking(true);
    setFailure(undefined);
    const response = await plansApi.activate(draft);
    if (signal.aborted) return;
    // Xác minh trạng thái sau khi mất phản hồi. Lệnh kích hoạt thứ hai sẽ
    // bị CAS từ chối nếu lệnh trước đã áp dụng.
    const reread =
      response.error?.code === 'network' || response.error?.code === 'internal'
        ? await plansApi.get(id, signal)
        : undefined;
    if (signal.aborted) return;
    if (response.data || reread?.data?.status === 'active') {
      onActivated?.();
      navigate(href);
      return;
    }
    activating.current = false;
    setWorking(false);
    setFailure(response.error);
  }

  function weekLink(week: PlanDetail['plan']['weeks'][number], index: number) {
    if (!draft || draft.status === 'archived' || week.endDate < draft.today) return null;
    if (
      !week.workouts.some(
        ({ date, purpose }) => date >= draft.today && purpose !== 'benchmark_test',
      )
    )
      return null;
    return (
      <div className="px-4 pt-2">
        <Button
          variant="secondary"
          fullWidth
          href={`${href}/weeks/${week.startDate}/edit`}
          aria-label={`Đổi lịch tuần ${formatNumberVi(index + 1)}`}
          onClick={onLink}
        >
          Đổi lịch tuần
        </Button>
      </div>
    );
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
        variant="primary"
        fullWidth
        href={`${href}/workouts/${item.id}/edit`}
        aria-label={`Sửa bài ${formatPlanWeekday(date)} ${formatPlanDate(date)}`}
        onClick={onLink}
      >
        Sửa bài
      </Button>
    );
  }

  function pushStatus({ date }: PlanWorkout) {
    const item = draft?.workouts.find((run) => run.date === date);
    if (!draft || !item || draft.status !== 'active' || date < draft.today) return null;
    return <WorkoutPushStatus workoutId={item.id} />;
  }

  function reload() {
    setResult(undefined);
    setFailure(undefined);
    setRetry((value) => value + 1);
  }

  const actionLinks = draft && (
    <>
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
      {draft.status === 'active' && (
        <ConfirmDialog
          title="Huỷ plan?"
          description={
            <span className="wrap-anywhere">
              “{draft.request.name}” chuyển vào Lưu trữ. Bài từ hôm nay sẽ được gỡ khỏi
              intervals.icu nếu đã kết nối; bài đã qua giữ nguyên. Sau đó bạn có thể xoá hẳn plan.
            </span>
          }
          trigger={<Button variant="secondary">Huỷ plan</Button>}
          confirmLabel="Huỷ plan"
          danger
          errorMessage="Chưa huỷ được plan. Hãy thử lại."
          onConfirm={async () => {
            await plansApi.cancel(draft.id);
            onDeleted?.();
            reload();
          }}
        />
      )}
      {draft.status !== 'active' && (
        <ConfirmDialog
          title="Xoá plan?"
          description={
            <span className="wrap-anywhere">
              Xoá hẳn “{draft.request.name}” cùng mọi bài tập của nó. Bài đã qua từng gửi lên
              intervals.icu vẫn giữ ở đó. Không hoàn tác được.
            </span>
          }
          trigger={<Button variant="secondary">Xoá plan</Button>}
          confirmLabel="Xoá plan"
          danger
          errorMessage="Chưa xoá được plan. Nếu vừa huỷ plan, hãy đợi vài phút để app gỡ bài khỏi intervals.icu rồi thử lại."
          onConfirm={async () => {
            await plansApi.remove(draft.id);
            onDeleted?.();
            navigate('/plans');
          }}
        />
      )}
    </>
  );
  const status = draft && (
    <div className="flex flex-wrap items-center gap-2">
      <Pill tone={draft.status === 'active' ? 'good' : 'neutral'}>
        {statusLabels[draft.status]}
      </Pill>
    </div>
  );

  return (
    <PlanLayout
      title={checking ? 'Kiểm tra plan' : (draft?.request.name ?? 'Plan')}
      titleBelowBar={!checking}
      onLink={onLink}
      back={
        checking
          ? { href, label: draft?.request.name ?? 'Lịch plan' }
          : { href: '/plans', label: 'Plan' }
      }
      context={checking ? draft?.request.name : dates}
      actions={
        draft &&
        !checking && (
          <>
            <div className="flex min-[900px]:hidden">
              <Popover
                title="Tuỳ chọn plan"
                trigger={
                  <IconButton aria-label="Tuỳ chọn plan" className="bg-card text-cobalt">
                    <span aria-hidden="true">•••</span>
                  </IconButton>
                }
              >
                <div className="grid gap-2">{actionLinks}</div>
              </Popover>
            </div>
            <div className="hidden flex-wrap gap-2 min-[900px]:flex">{actionLinks}</div>
          </>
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
          {checking && check ? (
            <>
              <PlanCheckResult
                check={check}
                showAiNote
                notices={
                  <>
                    {failure && (
                      <p role="alert" className="m-0 rounded-xl bg-err-bg p-3 text-sm text-err">
                        {failure.message}
                      </p>
                    )}
                    <PlanWarnings warnings={draft.warnings ?? []} />
                  </>
                }
              />
              {draft.status === 'draft' && (
                <Card title="Kích hoạt thủ công">
                  {!check.approvable || needsReview ? (
                    <>
                      <p className="m-0 text-sm text-err">
                        Hãy xem lại bản nháp và các mục dữ liệu trước khi kích hoạt.
                      </p>
                      <Button onClick={() => onReview(draft)}>Xem lại bản nháp</Button>
                    </>
                  ) : failure?.code === 'plan_conflict' || failure?.code === 'stale_revision' ? (
                    <Button onClick={reload}>Tải lại plan</Button>
                  ) : draft.active ? (
                    <ConfirmDialog
                      title="Thay plan đang áp dụng?"
                      description={
                        <span className="wrap-anywhere">
                          Plan “{draft.active.name}” sẽ chuyển vào Lưu trữ khi bạn kích hoạt “
                          {draft.request.name}”.
                        </span>
                      }
                      trigger={<Button disabled={working}>Kích hoạt plan</Button>}
                      confirmLabel="Thay plan"
                      onConfirm={activate}
                    />
                  ) : (
                    <Button disabled={working} onClick={() => void activate()}>
                      Kích hoạt plan
                    </Button>
                  )}
                </Card>
              )}
            </>
          ) : (
            <>
              {status}
              <SavedPlanSchedule
                draft={draft}
                editLink={editLink}
                pushStatus={pushStatus}
                weekLink={weekLink}
              />
            </>
          )}
          {checking && status}
        </>
      )}
    </PlanLayout>
  );
}
