import type { ActivityHistory } from '@run-planner/contracts';
import { BENCHMARK_RULES } from '@run-planner/domain';
import { Button, Spinner, formatNumberVi } from '@run-planner/ui';
import { useEffect, useId, useState } from 'react';
import { fetchActivityHistory } from '../activity';

type Item = ActivityHistory['items'][number];

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const dateText = (startAt: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(startAt));

/**
 * Vì sao buổi này không dùng làm HRmax được, theo spec §2.2: không có nhịp tim, hoặc Penn đã
 * chấm RPE dưới 9/10 (xác nhận không thay được bằng chứng đó). `undefined` khi chọn được.
 */
function effortBlocker(item: Pick<Item, 'maxHr' | 'rpe' | 'startAt'>, now: number) {
  if (item.maxHr === null) return 'Buổi này không có nhịp tim';
  if (now - Date.parse(item.startAt) > YEAR_MS) return 'Quá 12 tháng, HRmax đã hết hạn';
  if (item.rpe !== null && item.rpe < BENCHMARK_RULES.minRpe) {
    return `Bạn đã chấm RPE ${item.rpe}/10, dưới ${BENCHMARK_RULES.minRpe}/10 nên không tính là hết sức`;
  }
  return undefined;
}

/**
 * Chọn buổi đã chạy hết sức trong danh sách buổi đã đồng bộ (T70), thay cho ô gõ mã buổi chạy.
 * Giá trị gửi đi là mã buổi trong app (`name="activity"`), máy chủ kiểm lại quyền sở hữu.
 */
export function EffortPicker() {
  const hintId = useId();
  const [items, setItems] = useState<Item[]>();
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [now] = useState(() => Date.now());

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
    } else setError(result.error);
  }

  return (
    <fieldset aria-describedby={hintId} className="m-0 grid gap-2 border-0 p-0">
      <legend className="mb-1 p-0 text-headline font-semibold">
        Chọn buổi bạn đã chạy hết sức
      </legend>
      <p id={hintId} className="m-0 text-footnote text-ink-2">
        Race hoặc buổi test bạn đã dốc toàn lực trong 12 tháng qua. App lấy nhịp tim cao nhất của
        buổi đó làm HRmax, dùng được 1 năm. Buổi bạn đã chấm RPE dưới {BENCHMARK_RULES.minRpe}/10
        không chọn được.
      </p>
      {!items && !error && (
        <p role="status" className="m-0 flex items-center gap-2 text-ink-2">
          <Spinner /> Đang tải buổi chạy…
        </p>
      )}
      {items?.length === 0 && (
        <p className="m-0 text-body text-ink-2">
          Chưa có buổi chạy nào được đồng bộ. Hãy đồng bộ đồng hồ, hoặc chuyển sang chế độ Cơ bản.
        </p>
      )}
      {items && items.length > 0 && (
        <ul role="list" className="m-0 grid list-none gap-2 p-0">
          {items.map((item) => {
            const blocker = effortBlocker(item, now);
            const auto = !blocker && item.rpe !== null;
            const noteId = `${hintId}-${item.id}`;
            return (
              <li key={item.id}>
                <label
                  className={`flex min-h-[56px] items-center gap-3 rounded-2xl bg-subtle px-3 py-2 has-[:checked]:outline-2 has-[:checked]:outline-cobalt ${blocker ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <input
                    type="radio"
                    name="activity"
                    value={item.id}
                    required
                    disabled={blocker !== undefined}
                    aria-describedby={blocker || auto ? noteId : undefined}
                    className="h-5 w-5 shrink-0 accent-cobalt"
                  />
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate text-body font-semibold">
                      {item.name ?? 'Buổi chạy'}
                    </span>
                    <span className="text-footnote text-ink-2 tabular-nums">
                      {dateText(item.startAt)} · {formatNumberVi(item.distanceM / 1000, 2)} km
                    </span>
                    {(blocker || auto) && (
                      <span id={noteId} className="text-footnote text-ink-2">
                        {blocker ?? `Đã tính tự động: bạn chấm RPE ${item.rpe}/10`}
                      </span>
                    )}
                  </span>
                  <span className="text-right text-subhead font-semibold tabular-nums">
                    {item.maxHr === null
                      ? 'Không có HR'
                      : `HR max ${formatNumberVi(item.maxHr, 0)}`}
                  </span>
                </label>
              </li>
            );
          })}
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
    </fieldset>
  );
}
