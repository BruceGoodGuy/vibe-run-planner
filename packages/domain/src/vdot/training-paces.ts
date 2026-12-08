import { err, ok, type Result } from '@run-planner/contracts';
import { TRAINING_PACE_TABLE } from './training-pace-table';
import { VDOT_MAX, VDOT_MIN } from './vdot-table';

/** Dải pace (giây/km, số nguyên). `fastS` ≤ `slowS`. */
export interface PaceRange {
  readonly fastS: number;
  readonly slowS: number;
}

export interface TrainingPaces {
  readonly vdot: number;
  readonly easy: PaceRange;
  readonly marathon: PaceRange;
  readonly threshold: PaceRange;
  readonly interval: PaceRange;
  readonly repetition: PaceRange;
  /** Cho `trace.pace_source` (spec §10). */
  readonly source: 'vdot-o2-2026-12-07';
}

export type TrainingPaceError = 'VDOT_OUT_OF_RANGE';

/** R nhanh hơn I 15 s/km (6 s mỗi 400 m): đúng ở cả 31 điểm VDOT O2. */
export const REPETITION_FASTER_THAN_INTERVAL_S = 15;

const COL = { easySlow: 1, easyFast: 2, marathon: 3, threshold: 4, interval: 5 } as const;

/** Pace chưa làm tròn ở `vdot`, nội suy tuyến tính giữa hai hàng VDOT nguyên. */
function paceAt(vdot: number, column: number): number {
  const first = TRAINING_PACE_TABLE[0]?.[0] ?? Number.NaN;
  const index = Math.floor(vdot) - first;
  const lower = TRAINING_PACE_TABLE[index];
  if (lower === undefined) throw new RangeError(`trainingPaces: VDOT ${vdot} ngoài bảng pace`);
  const pLower = lower[column] ?? Number.NaN;
  const upper = TRAINING_PACE_TABLE[index + 1];
  if (upper === undefined) return pLower;
  return pLower + (vdot - lower[0]) * ((upper[column] ?? Number.NaN) - pLower);
}

// Làm tròn tới giây; đầu nhanh làm tròn lên (chậm hơn, an toàn hơn) — quyết định T12 câu 3.
const fast = (s: number) => Math.ceil(s - 1e-9);
const slow = (s: number) => Math.round(s);

/** Dải từ pace ở VDOT tới pace ở VDOT − 1 (quyết định T12 câu 4). */
const range = (vdot: number, column: number, shiftS = 0): PaceRange => ({
  fastS: fast(paceAt(vdot, column) - shiftS),
  slowS: slow(paceAt(vdot - 1, column) - shiftS),
});

/**
 * Pace tập E/M/T/I/R cho một VDOT (spec §2.1), tra bảng sinh sẵn `training-pace-table.ts`.
 * Chỉ dùng + − × ÷: tất định. VDOT ngoài 30–85 trả lỗi.
 */
export function trainingPaces(vdot: number): Result<TrainingPaces, TrainingPaceError> {
  if (!Number.isFinite(vdot)) throw new RangeError(`trainingPaces: VDOT không hợp lệ (${vdot})`);
  if (vdot < VDOT_MIN || vdot > VDOT_MAX) return err('VDOT_OUT_OF_RANGE');
  return ok({
    vdot,
    easy: { fastS: fast(paceAt(vdot, COL.easyFast)), slowS: slow(paceAt(vdot, COL.easySlow)) },
    marathon: range(vdot, COL.marathon),
    threshold: range(vdot, COL.threshold),
    interval: range(vdot, COL.interval),
    repetition: range(vdot, COL.interval, REPETITION_FASTER_THAN_INTERVAL_S),
    source: 'vdot-o2-2026-12-07',
  });
}
