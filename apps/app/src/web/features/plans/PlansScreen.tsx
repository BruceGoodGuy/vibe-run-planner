import type { PlanSummary, PlansList } from '@run-planner/contracts';
import { Button, Card, IconArrowRight, Pill, SourceTag, formatNumberVi } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { plansApi } from './api';
import { crazyPaths, raceDistances } from './crazy-format';
import { formatPlanDate, formatPlanKm } from './format';
import { PlanLayout, type PlanNavigation } from './PlanLayout';

const sections = [
  { status: 'active', title: 'Đang áp dụng', empty: 'Chưa có plan đang áp dụng.' },
  { status: 'draft', title: 'Bản nháp', empty: 'Chưa có bản nháp.' },
  { status: 'archived', title: 'Lưu trữ', empty: 'Chưa có plan lưu trữ.' },
] as const;

function PlanRow({ plan, onLink }: { plan: PlanSummary; onLink: PlanNavigation['onLink'] }) {
  return (
    <a
      href={`/plans/${plan.id}`}
      onClick={onLink}
      className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-2 text-ink no-underline hover:text-cobalt"
    >
      <span className="min-w-0">
        <strong className="block wrap-anywhere">{plan.name}</strong>
        <span className="block text-sm text-ink-2">
          {formatPlanDate(plan.startDate)} → race {formatPlanDate(plan.raceDate)}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-2">
          {formatPlanKm(plan.distanceM)} · {formatNumberVi(plan.weeks)} tuần{' '}
          <SourceTag source="app" />
        </span>
      </span>
      <IconArrowRight className="shrink-0 text-cobalt" />
    </a>
  );
}

export function PlansScreen({
  onLink,
  onNew,
  onCrazy,
}: {
  onLink: PlanNavigation['onLink'];
  onNew: (distance?: number) => void;
  onCrazy: () => void;
}) {
  const [data, setData] = useState<PlansList>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void plansApi.list(undefined, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.data) setData(result.data);
      else setError(result.error.message);
    });
    return () => abort.abort();
  }, [retry]);

  async function next() {
    if (!data?.nextCursor || pending) return;
    setPending(true);
    setError('');
    const result = await plansApi.list(data.nextCursor);
    setPending(false);
    if (result.data) setData({ ...result.data, items: [...data.items, ...result.data.items] });
    else setError(result.error.message);
  }

  return (
    <PlanLayout
      title="Tất cả plan"
      onLink={onLink}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onNew()}>Tạo plan mới</Button>
          <Button href="/plans/import" variant="secondary" onClick={onLink}>
            Import JSON
          </Button>
        </div>
      }
    >
      {!data && !error && <p role="status">Đang tải danh sách plan…</p>}
      {error && (
        <Card as="div">
          <p role="alert" className="m-0 text-err">
            {error}
          </p>
          {!data && (
            <Button
              variant="secondary"
              onClick={() => {
                setError('');
                setRetry(retry + 1);
              }}
            >
              Thử lại
            </Button>
          )}
        </Card>
      )}
      {data &&
        sections.map(({ status, title, empty }) => {
          const items =
            status === 'active'
              ? data.active
                ? [data.active]
                : []
              : data.items.filter((item) => item.status === status);
          return (
            <section key={status} className="flex flex-col gap-2">
              <h2 className="m-0 text-sm font-bold text-ink-2 uppercase">{title}</h2>
              <Card
                as="div"
                className={`gap-1 py-2 ${status === 'active' && data.active ? 'border-cobalt!' : ''}`}
              >
                {status === 'active' && data.active && (
                  <div className="px-3 pt-1">
                    <Pill>Chưa hỗ trợ đồng bộ đồng hồ</Pill>
                  </div>
                )}
                {items.length === 0 && <p className="m-0 px-3 py-2 text-sm text-ink-2">{empty}</p>}
                {items.map((item) => (
                  <PlanRow key={item.id} plan={item} onLink={onLink} />
                ))}
              </Card>
            </section>
          );
        })}
      {data?.nextCursor && (
        <Button variant="secondary" disabled={pending} onClick={() => void next()}>
          Xem thêm plan
        </Button>
      )}
      <a
        href={crazyPaths.setup}
        onClick={(event) => {
          if (
            event.button === 0 &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey &&
            !event.altKey
          ) {
            event.preventDefault();
            onCrazy();
          }
        }}
        className="on-cobalt flex min-h-11 items-center justify-between gap-3 rounded-[20px] bg-cobalt p-4 text-on-tint no-underline focus-visible:outline-on-tint focus-visible:outline-offset-[-3px]"
      >
        <span>
          <span className="block text-xs font-bold text-on-cobalt uppercase">Khi race tới gần</span>
          <strong className="block text-xl uppercase">Crazy mode</strong>
        </span>
        <IconArrowRight />
      </a>
      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-sm font-bold text-ink-2 uppercase">Cự ly hỗ trợ</h2>
        <div className="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
          {raceDistances.map(({ value, label }) => (
            <Button variant="secondary" key={value} onClick={() => onNew(Number(value))}>
              {label}
            </Button>
          ))}
        </div>
      </section>
    </PlanLayout>
  );
}
