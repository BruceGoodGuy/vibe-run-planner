import type { WorkoutPushOverview } from '@run-planner/contracts';
import { Button, Pill } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { plansApi } from './api';
import { pushText } from './push-text';

/** Trạng thái gửi của một bài. Tải khi mở bài nên luôn là trạng thái mới nhất. */
export function WorkoutPushStatus({ workoutId }: { workoutId: string }) {
  const [overview, setOverview] = useState<WorkoutPushOverview>();
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    void plansApi.pushOverview(abort.signal).then(({ data }) => {
      if (abort.signal.aborted) return;
      setOverview(data);
      setFailed(!data);
    });
    return () => abort.abort();
  }, []);

  async function retry() {
    setWorking(true);
    const { data } = await plansApi.retryPush();
    if (data) setOverview(data);
    setFailed(!data);
    setWorking(false);
  }

  const item = overview?.items.find((run) => run.workoutId === workoutId);
  const text = overview && item && pushText(overview, item);
  return (
    <section aria-label="Gửi lên intervals.icu" className="grid justify-items-start gap-2">
      <div role="status" className="grid justify-items-start gap-1">
        {!overview && !failed && (
          <span className="text-[13px] text-ink-2">Đang xem trạng thái gửi…</span>
        )}
        {text && (
          <>
            <Pill tone={text.tone}>{text.title}</Pill>
            {text.detail && <span className="text-[13px] text-ink-2">{text.detail}</span>}
          </>
        )}
        {failed && (
          <span className="text-[13px] text-ink-2">Chưa xem được trạng thái gửi bài.</span>
        )}
      </div>
      {text?.retry && (
        <Button variant="secondary" disabled={working} onClick={() => void retry()}>
          {working ? 'Đang gửi lại…' : 'Gửi lại'}
        </Button>
      )}
    </section>
  );
}
