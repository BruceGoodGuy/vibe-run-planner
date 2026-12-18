import type { ActivityHistory } from '@run-planner/contracts';
import { Button, InfoNote, Spinner, StickyHeader, formatNumberVi } from '@run-planner/ui';
import { useEffect, useState, type MouseEventHandler } from 'react';
import { fetchActivityHistory } from './api';
import { activityHref, durationText, paceText, startText } from './activity-text';
import { RouteMap } from './RouteMap';

type Item = ActivityHistory['items'][number];

const main =
  'mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 pt-4 pb-6 min-[900px]:max-w-[720px]';

/** Màn Lịch sử chạy (T67): mỗi buổi một dòng, có hình thu nhỏ đường chạy. */
export function ActivityHistoryScreen({
  onLink,
  backHref,
  backLabel,
}: {
  readonly onLink: MouseEventHandler<HTMLAnchorElement>;
  readonly backHref: string;
  readonly backLabel: string;
}) {
  const [items, setItems] = useState<Item[]>();
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetchActivityHistory(undefined, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if ('data' in result) {
        setItems(result.data.items);
        setNext(result.data.nextBefore);
      } else setError(result.error);
    });
    return () => controller.abort();
  }, []);

  async function more() {
    if (!next) return;
    setLoading(true);
    const result = await fetchActivityHistory(next);
    setLoading(false);
    if ('data' in result) {
      setItems((current) => [...(current ?? []), ...result.data.items]);
      setNext(result.data.nextBefore);
      setError(undefined);
    } else setError(result.error);
  }

  return (
    <>
      <StickyHeader backHref={backHref} backLabel={backLabel} onBackClick={onLink} />
      <main className={main}>
        <h1 className="m-0 text-large-title font-bold">Lịch sử chạy</h1>
        {!items && !error && (
          <div role="status" className="flex items-center gap-2 text-ink-2">
            <Spinner /> Đang tải lịch sử chạy…
          </div>
        )}
        {items && items.length === 0 && (
          <InfoNote title="Chưa có buổi chạy">Buổi chạy đồng bộ từ đồng hồ sẽ hiện ở đây.</InfoNote>
        )}
        {items && items.length > 0 && (
          <ul role="list" className="m-0 grid list-none gap-2 p-0">
            {items.map((item) => (
              <li key={item.id}>
                <HistoryRow item={item} onLink={onLink} />
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="m-0 rounded-xl bg-err-bg p-3 text-sm text-err">
            {error}
          </p>
        )}
        {next && (
          <Button variant="secondary" disabled={loading} onClick={() => void more()}>
            {loading ? 'Đang tải…' : 'Xem buổi cũ hơn'}
          </Button>
        )}
      </main>
    </>
  );
}

function HistoryRow({
  item,
  onLink,
}: {
  readonly item: Item;
  readonly onLink: MouseEventHandler<HTMLAnchorElement>;
}) {
  const km = item.distanceM / 1000;
  const pace = km > 0 ? paceText(item.durationS / km) : null;
  return (
    <a
      href={activityHref(item.id)}
      onClick={onLink}
      className="flex min-h-[72px] items-center gap-3 rounded-[20px] bg-card p-3 text-ink no-underline"
    >
      <span className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-subtle">
        {item.route ? (
          <RouteMap route={item.route} compact />
        ) : (
          <span aria-hidden="true" className="text-footnote text-ink-2">
            —
          </span>
        )}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-body font-semibold">{item.name ?? 'Buổi chạy'}</span>
        <span className="text-footnote text-ink-2">{startText(item.startAt)}</span>
        <span className="flex flex-wrap gap-x-3 text-subhead tabular-nums">
          <span>
            <strong>{formatNumberVi(km, 2)}</strong> km
          </span>
          <span>{durationText(item.durationS)}</span>
          {pace && <span>{pace}/km</span>}
          {item.avgHr !== null && <span>{formatNumberVi(item.avgHr, 0)} nhịp/phút</span>}
        </span>
      </span>
    </a>
  );
}
