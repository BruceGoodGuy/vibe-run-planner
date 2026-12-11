import type { FitRecord, FitTimerEvent } from '@run-planner/contracts';

/** Các khoảng pause theo đồng hồ thật, xếp theo thời gian, không chồng nhau. */
export function timerPauses(events: readonly FitTimerEvent[]): { from: number; to: number }[] {
  const sorted = [...events].sort((a, b) => a.t - b.t);
  const result: { from: number; to: number }[] = [];
  let stoppedAt: number | null = null;
  for (const e of sorted) {
    if (e.type === 'stop' && stoppedAt === null) stoppedAt = e.t;
    if (e.type === 'start' && stoppedAt !== null) {
      result.push({ from: stoppedAt, to: e.t });
      stoppedAt = null;
    }
  }
  if (stoppedAt !== null) result.push({ from: stoppedAt, to: Number.POSITIVE_INFINITY });
  return result;
}

function inTimeOrder(records: readonly FitRecord[]): readonly FitRecord[] {
  for (let i = 1; i < records.length; i++) {
    if ((records[i] as FitRecord).t < (records[i - 1] as FitRecord).t) {
      return [...records].sort((a, b) => a.t - b.t);
    }
  }
  return records;
}

export interface TimerRecord {
  readonly record: FitRecord;
  readonly timerS: number;
  readonly activeUntilS: number;
  readonly paused: boolean;
}

/** Chiếu điểm đo sang trục timer và trả biên giữ mẫu trước pause kế tiếp. */
export function* timerRecords(
  records: readonly FitRecord[],
  pauses: ReturnType<typeof timerPauses>,
  sampleLimitS = Number.POSITIVE_INFINITY,
): Generator<TimerRecord> {
  let gap = 0;
  let pausedBefore = 0;
  for (const record of inTimeOrder(records)) {
    let current = pauses[gap];
    while (current !== undefined && record.t >= current.to) {
      pausedBefore += current.to - current.from;
      current = pauses[++gap];
    }
    const inPause = current !== undefined && record.t > current.from ? record.t - current.from : 0;
    const timerS = record.t - pausedBefore - inPause;
    // Record dùng timestamp nguyên giây, còn FIT session giữ giây lẻ. Điểm trong
    // cùng giây cuối giữ quãng đường đo tại biên timer, không kéo dài HR/cadence.
    yield {
      record,
      timerS: timerS === Math.ceil(sampleLimitS) ? sampleLimitS : timerS,
      activeUntilS: current === undefined ? Number.POSITIVE_INFINITY : current.from - pausedBefore,
      paused: inPause > 0,
    };
  }
}
