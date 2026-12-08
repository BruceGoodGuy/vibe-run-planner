import { VDOT_DISTANCES_M, type VdotDistanceM } from './vdot/vdot-table';

/** Cự ly chuẩn (mét). Một chỗ khai báo cho mục tiêu (T13), sinh plan (T14, T15) và kiểm tra (T16). */
export const HALF_MARATHON_M = 21097.5;
export const MARATHON_M = 42195;

/** Cự ly chuẩn engine nhận làm mốc và đích: 3K, 5K, 10K, 15K, HM, marathon (T13, câu 3). */
export type StandardDistanceM = VdotDistanceM;
export const STANDARD_DISTANCES_M = VDOT_DISTANCES_M;

export function isStandardDistance(distanceM: number): distanceM is StandardDistanceM {
  return (STANDARD_DISTANCES_M as readonly number[]).includes(distanceM);
}
