import { err, ok, type Result } from '@run-planner/contracts';
import { VDOT_DISTANCES_M, VDOT_MAX, VDOT_MIN, VDOT_TABLE, type VdotDistanceM } from './vdot-table';

export interface Performance {
  /** Quãng đường (mét). Phải là một cự ly chuẩn của bảng: 3K, 5K, 10K, 15K, HM, M. */
  readonly distanceM: number;
  /** Thời gian (giây), đã quy về điều kiện chuẩn nếu cần (nhiệt). */
  readonly timeS: number;
}

export interface VdotResult {
  /** VDOT làm tròn 1 chữ số thập phân (ví dụ 46,8). */
  readonly vdot: number;
  readonly distanceM: VdotDistanceM;
  readonly timeS: number;
  /** Cho `trace.pace_source` (spec §10). */
  readonly source: 'daniels-gilbert-1979';
}

export type VdotError = 'UNSUPPORTED_DISTANCE' | 'VDOT_OUT_OF_RANGE';

const isTableDistance = (meters: number): meters is VdotDistanceM =>
  (VDOT_DISTANCES_M as readonly number[]).includes(meters);

/**
 * Tra VDOT từ một mốc thành tích: tìm hai hàng VDOT nguyên kẹp thời gian ở đúng cự ly, nội suy
 * tuyến tính, làm tròn 1 chữ số thập phân. Chỉ dùng phép + − × ÷ nên tất định trên mọi runtime.
 * Cự ly không chuẩn hoặc thời gian ngoài bảng (VDOT 30–85) trả lỗi, không ngoại suy.
 */
export function vdotFromPerformance(perf: Performance): Result<VdotResult, VdotError> {
  if (!Number.isFinite(perf.timeS) || perf.timeS <= 0 || !Number.isFinite(perf.distanceM)) {
    throw new RangeError(`vdotFromPerformance: quãng đường hoặc thời gian không hợp lệ`);
  }
  if (!isTableDistance(perf.distanceM)) return err('UNSUPPORTED_DISTANCE');
  const column = 1 + VDOT_DISTANCES_M.indexOf(perf.distanceM);

  // Thời gian giảm dần khi VDOT tăng.
  for (let i = 0; i + 1 < VDOT_TABLE.length; i += 1) {
    const slower = VDOT_TABLE[i];
    const faster = VDOT_TABLE[i + 1];
    if (slower === undefined || faster === undefined) break;
    const tSlow = slower[column];
    const tFast = faster[column];
    if (tSlow === undefined || tFast === undefined) break;
    if (perf.timeS <= tSlow && perf.timeS >= tFast) {
      const exact = slower[0] + (tSlow - perf.timeS) / (tSlow - tFast);
      return ok({
        vdot: Math.round(exact * 10) / 10,
        distanceM: perf.distanceM,
        timeS: perf.timeS,
        source: 'daniels-gilbert-1979',
      });
    }
  }
  return err('VDOT_OUT_OF_RANGE');
}

/**
 * Thời gian (giây, chưa làm tròn) ở cự ly chuẩn cho một VDOT, nội suy tuyến tính giữa hai hàng.
 * VDOT ngoài 30–85 là lỗi lập trình (đầu vào phải lấy từ `vdotFromPerformance`).
 */
export function timeAtVdot(distanceM: VdotDistanceM, vdot: number): number {
  if (!Number.isFinite(vdot) || vdot < VDOT_MIN || vdot > VDOT_MAX) {
    throw new RangeError('timeAtVdot: VDOT ngoài bảng 30–85');
  }
  const column = 1 + VDOT_DISTANCES_M.indexOf(distanceM);
  const first = VDOT_TABLE[0]?.[0] ?? Number.NaN;
  const index = Math.floor(vdot) - first;
  const lower = VDOT_TABLE[index];
  if (!Number.isFinite(vdot) || lower === undefined) {
    throw new RangeError(`timeAtVdot: VDOT ${vdot} ngoài bảng`);
  }
  const tLower = lower[column] ?? Number.NaN;
  const upper = VDOT_TABLE[index + 1];
  if (upper === undefined) return tLower; // đúng VDOT_MAX
  const tUpper = upper[column] ?? Number.NaN;
  return tLower + (vdot - lower[0]) * (tUpper - tLower);
}
