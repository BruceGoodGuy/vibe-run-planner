import type { PlanSummary, PlansList } from '@run-planner/contracts';
import {
  Button,
  Card,
  IconArrowRight,
  IconCalendar,
  IconChevronRight,
  IconPlus,
  IconSparkles,
  ListGroup,
  ListRow,
  Pill,
  Sheet,
  SourceTag,
} from '@run-planner/ui';
import { useState } from 'react';
import { plansApi } from './api';
import { crazyPaths } from './crazy-format';
import { formatPlanDate, formatPlanKm, formatPlanWeekday } from './format';
import { PlanLayout, type PlanNavigation } from './PlanLayout';
import type { usePlanList } from './use-plan-list';

const sections = [
  { status: 'draft', title: 'Bản nháp', empty: 'Chưa có bản nháp.' },
  { status: 'archived', title: 'Lưu trữ', empty: 'Chưa có plan lưu trữ.' },
] as const;

function PlanDates({ plan }: { plan: PlanSummary }) {
  return (
    <>
      {formatPlanDate(plan.startDate)} → race {formatPlanWeekday(plan.raceDate)}{' '}
      {formatPlanDate(plan.raceDate)}
    </>
  );
}

export function PlansScreen({
  onLink,
  onNew,
  onCrazy,
  list,
}: {
  onLink: PlanNavigation['onLink'];
  onNew: () => void;
  onCrazy: () => void;
  list: Pick<ReturnType<typeof usePlanList>, 'data' | 'error' | 'load'>;
}) {
  const [creating, setCreating] = useState(false);
  const [additional, setAdditional] = useState<{ first: PlansList; all: PlansList }>();
  const [pageError, setPageError] = useState('');
  const [pending, setPending] = useState(false);
  const first = list.data;
  const data = additional && additional.first === first ? additional.all : first;
  const error = list.error || pageError;

  async function next() {
    if (!first || !data?.nextCursor || pending) return;
    setPending(true);
    setPageError('');
    const result = await plansApi.list(data.nextCursor);
    setPending(false);
    if (result.data) {
      setAdditional({
        first,
        all: { ...result.data, items: [...data.items, ...result.data.items] },
      });
    } else {
      setPageError(result.error.message);
    }
  }

  return (
    <PlanLayout
      title="Plan"
      onLink={onLink}
      actions={
        <Sheet
          title="Tạo plan mới"
          open={creating}
          onOpenChange={setCreating}
          trigger={
            <button
              type="button"
              aria-label="Tạo plan mới"
              className="inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-cobalt text-on-tint focus-visible:outline-offset-[-5px] focus-visible:outline-on-tint min-[900px]:rounded-xl min-[900px]:bg-data-50 min-[900px]:px-4 min-[900px]:text-cobalt min-[900px]:focus-visible:outline-cobalt"
            >
              <IconPlus size={20} />
              <span className="hidden text-callout min-[900px]:inline">Tạo plan mới</span>
            </button>
          }
        >
          <ListGroup className="grid gap-4 overflow-visible!">
            <ListRow
              className="rounded-2xl bg-subtle py-2 before:hidden!"
              icon={<IconCalendar size={20} />}
              title={<strong>Plan chuẩn</strong>}
              description="5K đến marathon · cần đủ số tuần theo cự ly"
              onClick={() => {
                setCreating(false);
                onNew();
              }}
            />
            <ListRow
              className="rounded-2xl bg-subtle py-2 before:hidden!"
              icon={<IconSparkles size={20} />}
              title={<strong>Crazy mode</strong>}
              description="Race gần · chỉ giảm tải khi còn dưới 7 ngày"
              onClick={() => {
                setCreating(false);
                onCrazy();
              }}
            />
            <ListRow
              className="rounded-2xl bg-subtle py-2 before:hidden!"
              icon={<IconArrowRight size={20} />}
              title={<strong>Nhập plan có sẵn</strong>}
              description="Tệp hoặc nội dung JSON theo mẫu"
              href="/plans/import"
              onClick={onLink}
            />
          </ListGroup>
        </Sheet>
      }
    >
      {!data && !error && <p role="status">Đang tải danh sách plan…</p>}
      {error && (
        <Card as="div">
          <p role="alert" className="m-0 text-err">
            {error}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              if (data) void next();
              else {
                setPageError('');
                list.load();
              }
            }}
          >
            Thử lại
          </Button>
        </Card>
      )}
      {data && (
        <>
          <section className="grid gap-3" aria-labelledby="plans-active">
            <h2 id="plans-active" className="m-0 px-1 text-title-3 font-semibold">
              Đang chạy
            </h2>
            {data.active ? (
              <div className="grid gap-3 rounded-[18px] bg-card p-4 min-[900px]:rounded-[20px]">
                <a
                  href={`/plans/${data.active.id}`}
                  onClick={onLink}
                  className="flex min-h-11 min-w-0 items-start justify-between gap-2 rounded-lg text-ink no-underline hover:text-cobalt"
                >
                  <span className="grid min-w-0 gap-2">
                    <span className="flex flex-wrap items-center gap-2">
                      <Pill tone="cobalt">{data.active.weeks} tuần</Pill>
                      <SourceTag source="app" />
                    </span>
                    <strong className="text-title-2 wrap-anywhere">{data.active.name}</strong>
                    <span className="text-callout text-ink-2">
                      <PlanDates plan={data.active} />
                    </span>
                  </span>
                  <IconChevronRight size={16} className="mt-1 shrink-0 text-ink-2" />
                </a>
                <p className="m-0 text-footnote text-ink-2">Chưa hỗ trợ đồng bộ đồng hồ</p>
                <Button
                  href={`/plans/${data.active.id}/check`}
                  onClick={onLink}
                  variant="secondary"
                >
                  Kiểm tra
                </Button>
              </div>
            ) : (
              <p className="m-0 rounded-2xl bg-card p-4 text-subhead text-ink-2">
                Chưa có plan đang áp dụng.
              </p>
            )}
          </section>
          {sections.map(({ status, title, empty }) => {
            const items = data.items.filter((item) => item.status === status);
            return (
              <section key={status} className="grid gap-3" aria-labelledby={`plans-${status}`}>
                <h2 id={`plans-${status}`} className="m-0 px-1 text-title-3 font-semibold">
                  {title}
                </h2>
                {items.length === 0 ? (
                  <p className="m-0 rounded-2xl bg-card p-4 text-subhead text-ink-2">{empty}</p>
                ) : (
                  <ListGroup>
                    {items.map((plan) => (
                      <ListRow
                        key={plan.id}
                        href={`/plans/${plan.id}`}
                        onClick={onLink}
                        icon={<IconCalendar size={17} />}
                        title={<strong className="font-semibold wrap-anywhere">{plan.name}</strong>}
                        description={
                          <>
                            <PlanDates plan={plan} />
                            <span className="mt-1 flex flex-wrap items-center gap-2">
                              {formatPlanKm(plan.distanceM)} · {plan.weeks} tuần{' '}
                              <SourceTag source="app" />
                            </span>
                          </>
                        }
                      />
                    ))}
                  </ListGroup>
                )}
              </section>
            );
          })}
        </>
      )}
      {data?.nextCursor && (
        <Button variant="secondary" disabled={pending} onClick={() => void next()}>
          {pending ? 'Đang tải thêm plan…' : 'Xem thêm plan'}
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
        className="flex min-h-11 items-center gap-3 rounded-[18px] bg-hero p-4 text-on-hero no-underline focus-visible:outline-offset-[-5px] focus-visible:outline-on-hero min-[900px]:rounded-[20px]"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-data-50 text-cobalt">
          <IconSparkles size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block text-headline">Race chỉ còn vài tuần?</strong>
          <span className="block text-footnote text-on-hero-2">Crazy mode</span>
        </span>
        <IconArrowRight className="shrink-0" />
      </a>
    </PlanLayout>
  );
}
