import { StickyActionBar, formatNumberVi } from '@run-planner/ui';
import type { ReactNode } from 'react';
import { blockLabel, shortDate, type CrazyPlan } from './crazy-format';
import { PLAN_DAY_MS, planDateMs } from './format';

const blockColor: Record<CrazyPlan['blocks'][number]['kind'], string> = {
  easy: 'fill-easy bg-easy',
  test_recovery: 'fill-quality bg-quality',
  build: 'fill-cobalt bg-cobalt',
  taper: 'fill-lime bg-lime',
  race: 'fill-ink bg-ink',
};

/** Dải các khối từ hôm nay tới race, chiều rộng theo số ngày. */
export function CrazyBlocks({ plan }: { plan: CrazyPlan }) {
  const dayCount = ({ startDate, endDate }: CrazyPlan['blocks'][number]) =>
    1 + (planDateMs(endDate) - planDateMs(startDate)) / PLAN_DAY_MS;
  const total = plan.blocks.reduce((sum, block) => sum + dayCount(block), 0);
  const blocks: (CrazyPlan['blocks'][number] & { days: number; x: number; width: number })[] = [];
  let x = 0;
  for (const block of plan.blocks) {
    const days = dayCount(block);
    const slot = (400 * days) / total;
    const gap: number = blocks.length === plan.blocks.length - 1 ? 0 : Math.min(4, slot / 4);
    blocks.push({ ...block, days, x, width: slot - gap });
    x += slot;
  }
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox="0 0 400 10"
        preserveAspectRatio="none"
        className="h-2.5 w-full"
      >
        {blocks.map(({ kind, startDate, x, width }) => (
          <rect
            key={`${kind}-${startDate}`}
            x={x}
            width={width}
            height={10}
            rx={Math.min(5, width / 2)}
            className={blockColor[kind]}
          />
        ))}
      </svg>
      <ul role="list" aria-label="Các khối" className="m-0 grid list-none gap-1 p-0 text-footnote">
        {blocks.map(({ kind, startDate, endDate, days }) => (
          <li key={`${kind}-${startDate}`} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`size-2.5 shrink-0 rounded-full ${blockColor[kind]}`}
            />
            <span className="grow">
              {blockLabel[kind]} · {formatNumberVi(days)} ngày
            </span>
            <span className="text-ink-2">
              {startDate === endDate
                ? shortDate(startDate)
                : `${shortDate(startDate)}–${shortDate(endDate)}`}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Thanh nút dính đáy chung của bốn màn Crazy. */
export function CrazyActions({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <StickyActionBar className="z-[1] -mx-4 mt-auto px-4! min-[900px]:-mx-10 min-[900px]:px-10!">
      {note}
      <div className="flex gap-2 min-[900px]:justify-end [&>button]:min-h-[52px] [&>button:last-child]:grow min-[900px]:[&>button:last-child]:grow-0">
        {children}
      </div>
    </StickyActionBar>
  );
}
