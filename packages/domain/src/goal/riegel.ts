import { STANDARD_DISTANCES_M, type StandardDistanceM } from '../distances';
import { RIEGEL_EXPONENT, RIEGEL_FACTORS } from './riegel-factors';

export { RIEGEL_EXPONENT };

/**
 * Riegel: `T2 = T1 × (D2/D1)^k`, k = `RIEGEL_EXPONENT` (1,07 theo Vickers & Vertosick 2016, spec
 * §3.1). Tra hệ số sinh sẵn nên chỉ có một phép nhân (tất định). Trả số thực, chưa làm tròn.
 */
export function riegelTimeS(
  fromM: StandardDistanceM,
  timeS: number,
  toM: StandardDistanceM,
): number {
  const factor =
    RIEGEL_FACTORS[STANDARD_DISTANCES_M.indexOf(fromM)]?.[STANDARD_DISTANCES_M.indexOf(toM)];
  if (factor === undefined) throw new RangeError('riegelTimeS: cự ly không thuộc bảng');
  return timeS * factor;
}
