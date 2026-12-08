import { describe, expect, it } from 'vitest';
import { VDOT_DISTANCES_M } from '../vdot/vdot-table';
import { isStandardDistance, riegelTimeS } from './riegel';
import { RIEGEL_EXPONENT, RIEGEL_FACTORS } from './riegel-factors';

describe('Riegel (spec §3.1)', () => {
  it('số mũ 1,06 theo Riegel 1981', () => {
    expect(RIEGEL_EXPONENT).toBe(1.06);
  });

  it('bảng sinh sẵn khớp công thức (D2/D1)^1,06 ở mọi cặp cự ly', () => {
    VDOT_DISTANCES_M.forEach((from, i) => {
      VDOT_DISTANCES_M.forEach((to, j) => {
        expect(RIEGEL_FACTORS[i]?.[j]).toBeCloseTo((to / from) ** 1.06, 11);
      });
    });
  });

  it('ví dụ canvas: 5K 21:05 ra HM 1:36:59,25 (tính tay 1265 × 4,600199)', () => {
    expect(riegelTimeS(5000, 1265, 21097.5)).toBeCloseTo(5819.252, 3);
  });

  it('cùng cự ly thì giữ nguyên thời gian', () => {
    expect(riegelTimeS(10000, 2700, 10000)).toBe(2700);
  });

  it('chỉ nhận cự ly chuẩn', () => {
    expect(isStandardDistance(21097.5)).toBe(true);
    expect(isStandardDistance(21100)).toBe(false);
  });
});
