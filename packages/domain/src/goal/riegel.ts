import { VDOT_DISTANCES_M, type VdotDistanceM } from '../vdot/vdot-table';
import { RIEGEL_FACTORS } from './riegel-factors';

/** Cự ly chuẩn mà engine nhận làm mốc và đích (quyết định T13, câu 3). */
export function isStandardDistance(distanceM: number): distanceM is VdotDistanceM {
  return (VDOT_DISTANCES_M as readonly number[]).includes(distanceM);
}

/**
 * Riegel 1981: `T2 = T1 × (D2/D1)^1,06`, tra hệ số sinh sẵn nên chỉ có một phép nhân (tất định).
 * Trả số thực, chưa làm tròn: bên gọi quyết định cách làm tròn (spec §3.1).
 */
export function riegelTimeS(fromM: VdotDistanceM, timeS: number, toM: VdotDistanceM): number {
  const factor = RIEGEL_FACTORS[VDOT_DISTANCES_M.indexOf(fromM)]?.[VDOT_DISTANCES_M.indexOf(toM)];
  if (factor === undefined) throw new RangeError('riegelTimeS: cự ly không thuộc bảng');
  return timeS * factor;
}
