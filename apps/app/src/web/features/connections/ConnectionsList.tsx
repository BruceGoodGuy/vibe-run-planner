import {
  SyncStatusSchema,
  WorkoutPushOverviewSchema,
  type SyncStatus,
  type WorkoutPushOverview,
} from '@run-planner/contracts';
import { Button, ListGroup, ListRow } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { pullSummary, pushSummary, type ConnectionText } from './connections-text';

type Schema<T> = { safeParse(data: unknown): { success: true; data: T } | { success: false } };

async function load<T>(path: string, schema: Schema<T>, init: RequestInit = {}) {
  try {
    const response = await fetch(path, { ...init, credentials: 'same-origin' });
    if (response.ok) {
      const parsed = schema.safeParse(await response.json());
      if (parsed.success) return parsed.data;
    }
  } catch {
    // Không hiện chi tiết kết nối hay nội dung phản hồi.
  }
  return 'error' as const;
}

const tones = { good: 'text-good', neutral: 'text-ink-2', err: 'text-err' } as const;

function Row({ name, text }: { name: string; text: ConnectionText | 'error' | undefined }) {
  const value =
    text === undefined ? 'Đang tải…' : text === 'error' ? 'Không tải được' : text.status;
  const tone = text === undefined || text === 'error' ? 'text-ink-2' : tones[text.tone];
  return (
    <ListRow
      title={name}
      value={<span className={tone}>{value}</span>}
      description={text && text !== 'error' ? text.detail : undefined}
    />
  );
}

/** Mục "Kết nối" của Cài đặt (T29): chỉ trạng thái, không bao giờ hiện key hay token. */
export function ConnectionsList() {
  const [push, setPush] = useState<WorkoutPushOverview | 'error'>();
  const [pull, setPull] = useState<SyncStatus | 'error'>();
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    let live = true;
    void load('/api/sync/workouts', WorkoutPushOverviewSchema).then((value) => {
      if (live) setPush(value);
    });
    void load('/api/sync/status', SyncStatusSchema).then((value) => {
      if (live) setPull(value);
    });
    return () => {
      live = false;
    };
  }, []);

  const [pulling, setPulling] = useState(false);
  const pushText = push && push !== 'error' ? pushSummary(push) : push;
  const pullText = pull && pull !== 'error' ? pullSummary(pull) : pull;
  async function pullNow() {
    setPulling(true);
    setPull(await load('/api/sync/pull', SyncStatusSchema, { method: 'POST' }));
    setPulling(false);
  }
  async function retry() {
    setRetrying(true);
    setPush(await load('/api/sync/workouts/retry', WorkoutPushOverviewSchema, { method: 'POST' }));
    setRetrying(false);
  }

  return (
    <>
      <ListGroup>
        <Row name="intervals.icu · gửi bài lên đồng hồ" text={pushText} />
        <Row name="intervals.icu · buổi chạy và sức khoẻ" text={pullText} />
        <Row
          name="AI"
          text={{
            tone: 'neutral',
            status: 'Chưa dùng',
            detail: 'Mọi con số trong plan do app tính theo quy tắc, không do AI sinh.',
            retry: false,
          }}
        />
      </ListGroup>
      {pushText && pushText !== 'error' && pushText.retry && (
        <Button variant="secondary" disabled={retrying} onClick={() => void retry()}>
          {retrying ? 'Đang gửi lại…' : 'Gửi lại bài lỗi'}
        </Button>
      )}
      {pullText && pullText !== 'error' && pullText.retry && (
        <Button variant="secondary" disabled={pulling} onClick={() => void pullNow()}>
          {pulling ? 'Đang đồng bộ…' : 'Đồng bộ lại'}
        </Button>
      )}
      <p className="m-0 text-footnote text-ink-2">
        API key chỉ nằm trên máy chủ. App không bao giờ hiện hay gửi key xuống điện thoại.
      </p>
    </>
  );
}
