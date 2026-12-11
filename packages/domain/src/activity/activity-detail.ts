import type {
  ActivityDetail,
  FitActivity,
  FitLap,
  FitRecord,
  FitTimerEvent,
  KmSplit,
  LapDetail,
  LapKind,
  WorkoutStepDetail,
} from '@run-planner/contracts';

/**
 * Pace, nhịp tim, cadence từng km, từng lap và từng bước bài từ file FIT đã giải mã (spec §11.2, mức
 * "dữ liệu đo"). Số đo lấy thẳng từ FIT; cách tách km và gộp lap theo bước là quy tắc app (Penn duyệt
 * 2026-12-11, T10). Không gắn nhãn rep: file không phân biệt rep với bước chạy hồi (T21 làm).
 */
export const ACTIVITY_SPLIT_RULES = {
  /** Spec §11.2: "từng km". */
  splitM: 1000,
} as const;

/** Một điểm trên trục thời gian timer (giây, đã bỏ pause) và quãng đường tích luỹ (mét). */
interface Point {
  readonly timerS: number;
  readonly distanceM: number;
}

/** Một mẫu giữ giá trị từ `fromS` tới `toS` (giây timer). */
interface Span {
  readonly fromS: number;
  readonly toS: number;
  readonly hr: number | null;
  readonly cadenceSpm: number | null;
}

export function buildActivityDetail(fit: FitActivity): ActivityDetail {
  const laps: LapDetail[] = fit.laps.map((l, index) => ({
    index,
    kind: lapKind(l),
    distanceM: l.distanceM,
    durationS: l.timerS,
    paceSPerKm: pace(l.timerS, l.distanceM),
    avgHr: l.avgHr,
    maxHr: l.maxHr,
    avgCadenceSpm: l.avgCadenceSpm,
  }));
  const { session } = fit;
  return {
    summary: {
      startAt: session.startAt,
      distanceM: session.distanceM,
      timerS: session.timerS,
      elapsedS: session.elapsedS,
      paceSPerKm: pace(session.timerS, session.distanceM),
      avgHr: session.avgHr,
      maxHr: session.maxHr,
      avgCadenceSpm: session.avgCadenceSpm,
    },
    laps,
    kmSplits: kmSplits(fit.records, fit.timerEvents),
    steps: workoutSteps(fit.laps, laps),
  };
}

function pace(durationS: number, distanceM: number): number | null {
  // Nhân trước rồi chia một lần: 1100 s / 4,4 km ra đúng 250 thay vì 249,999….
  return distanceM > 0 && durationS > 0 ? (durationS * 1000) / distanceM : null;
}

/** Loại lap theo `intensity` của FIT; không có thì `other`. */
function lapKind(l: FitLap): LapKind {
  switch (l.intensity) {
    case 'warmup':
      return 'warmup';
    case 'cooldown':
      return 'cooldown';
    case 'rest':
    case 'recovery':
      return 'recovery';
    case 'active':
    case 'interval':
      return 'active';
    default:
      return 'other';
  }
}

/**
 * Gộp các lap liền nhau cùng `wktStepIndex` thành một bước bài. Lap không thuộc bài nào bị bỏ qua.
 * Hai lần lặp của cùng một bước mà không có bước khác xen giữa sẽ bị gộp làm một (bài thường có
 * bước nghỉ xen giữa).
 */
function workoutSteps(fitLaps: readonly FitLap[], laps: readonly LapDetail[]): WorkoutStepDetail[] {
  const groups: { stepIndex: number; laps: LapDetail[] }[] = [];
  for (const [i, fitLap] of fitLaps.entries()) {
    const stepIndex = fitLap.wktStepIndex;
    const lap = laps[i];
    if (stepIndex === null || lap === undefined) continue;
    const last = groups[groups.length - 1];
    const previousLap = last?.laps[last.laps.length - 1];
    if (last !== undefined && last.stepIndex === stepIndex && previousLap?.index === i - 1) {
      last.laps.push(lap);
    } else {
      groups.push({ stepIndex, laps: [lap] });
    }
  }
  return groups.map(({ stepIndex, laps: members }) => {
    const distanceM = members.reduce((s, l) => s + l.distanceM, 0);
    const durationS = members.reduce((s, l) => s + l.durationS, 0);
    const maxHrs = members.flatMap((l) => (l.maxHr === null ? [] : [l.maxHr]));
    return {
      stepIndex,
      kind: (members[0] as LapDetail).kind,
      lapIndices: members.map((l) => l.index),
      distanceM,
      durationS,
      paceSPerKm: pace(durationS, distanceM),
      avgHr: weightedByDuration(members, (l) => l.avgHr),
      maxHr: maxHrs.length > 0 ? Math.max(...maxHrs) : null,
      avgCadenceSpm: weightedByDuration(members, (l) => l.avgCadenceSpm),
    };
  });
}

function weightedByDuration(
  laps: readonly LapDetail[],
  value: (l: LapDetail) => number | null,
): number | null {
  let weighted = 0;
  let total = 0;
  for (const l of laps) {
    const v = value(l);
    if (v === null || l.durationS <= 0) continue;
    weighted += v * l.durationS;
    total += l.durationS;
  }
  return total > 0 ? weighted / total : null;
}

/** Các khoảng pause (giây đồng hồ thật), xếp theo thời gian, không chồng nhau. */
function pauses(events: readonly FitTimerEvent[]): { from: number; to: number }[] {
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

function kmSplits(records: readonly FitRecord[], events: readonly FitTimerEvent[]): KmSplit[] {
  const ordered = inTimeOrder(records);
  const gaps = pauses(events);

  // Một lượt: đổi giờ thật sang giờ timer (bỏ pause), dựng mẫu HR/cadence và điểm quãng đường.
  // Quãng đường không giảm: nhiễu làm số lùi thì giữ mức cao nhất đã đạt.
  const spans: Span[] = [];
  const points: Point[] = [];
  let gap = 0;
  let pausedBefore = 0; // tổng các pause đã qua hẳn
  let maxDistance = 0;
  for (const r of ordered) {
    let current = gaps[gap];
    while (current !== undefined && r.t >= current.to) {
      pausedBefore += current.to - current.from;
      gap += 1;
      current = gaps[gap];
    }
    const inPause = current !== undefined && r.t > current.from ? r.t - current.from : 0;
    const timerS = r.t - pausedBefore - inPause;
    const previous = spans[spans.length - 1];
    if (previous !== undefined) spans[spans.length - 1] = { ...previous, toS: timerS };
    spans.push({ fromS: timerS, toS: timerS, hr: r.hr, cadenceSpm: r.cadenceSpm });
    if (r.distanceM !== null) {
      maxDistance = Math.max(maxDistance, r.distanceM);
      points.push({ timerS, distanceM: maxDistance });
    }
  }
  const first = points[0];
  if (first === undefined) return [];
  if (first.timerS > 0 || first.distanceM > 0) points.unshift({ timerS: 0, distanceM: 0 });

  const { splitM } = ACTIVITY_SPLIT_RULES;
  const result: KmSplit[] = [];
  let from: Point = { timerS: 0, distanceM: 0 };
  let target = splitM;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    while (b.distanceM >= target) {
      // a.distanceM < target ≤ b.distanceM nên b.distanceM > a.distanceM.
      const ratio = (target - a.distanceM) / (b.distanceM - a.distanceM);
      const to = { timerS: a.timerS + ratio * (b.timerS - a.timerS), distanceM: target };
      result.push(split(result.length + 1, from, to, spans, false));
      from = to;
      target += splitM;
    }
  }
  const last = points[points.length - 1] as Point;
  if (last.distanceM > from.distanceM) {
    result.push(split(result.length + 1, from, last, spans, true));
  }
  return result;
}

function split(km: number, from: Point, to: Point, spans: readonly Span[], partial: boolean) {
  const distanceM = to.distanceM - from.distanceM;
  const durationS = to.timerS - from.timerS;
  return {
    km,
    distanceM,
    durationS,
    paceSPerKm: pace(durationS, distanceM),
    avgHr: timeWeighted(spans, from.timerS, to.timerS, (s) => s.hr),
    avgCadenceSpm: timeWeighted(spans, from.timerS, to.timerS, (s) => s.cadenceSpm),
    partial,
  };
}

/**
 * Trung bình theo thời gian trên [fromS, toS]; bỏ mẫu không có số. `spans` xếp theo thời gian,
 * nên tìm nhị phân mẫu đầu tiên để cả buổi chỉ duyệt mỗi mẫu khoảng một lần (trần CPU Workers).
 */
function timeWeighted(
  spans: readonly Span[],
  fromS: number,
  toS: number,
  value: (s: Span) => number | null,
): number | null {
  let lo = 0;
  let hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((spans[mid] as Span).toS <= fromS) lo = mid + 1;
    else hi = mid;
  }
  let weighted = 0;
  let total = 0;
  for (let i = lo; i < spans.length; i++) {
    const s = spans[i] as Span;
    if (s.fromS >= toS) break;
    const v = value(s);
    if (v === null) continue;
    const overlap = Math.min(s.toS, toS) - Math.max(s.fromS, fromS);
    if (overlap <= 0) continue;
    weighted += v * overlap;
    total += overlap;
  }
  return total > 0 ? weighted / total : null;
}
