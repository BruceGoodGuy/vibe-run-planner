import { describe, expect, it } from 'vitest';
import { VDOT_DISTANCES_M } from '../vdot/vdot-table';
import { isStandardDistance } from '../distances';
import { riegelTimeS } from './riegel';
import { RIEGEL_EXPONENT, RIEGEL_FACTORS } from './riegel-factors';

describe('Riegel (spec §3.1)', () => {
  it('số mũ 1,07 theo Vickers & Vertosick 2016 (đã kiểm trên người chạy giải trí)', () => {
    expect(RIEGEL_EXPONENT).toBe(1.07);
  });

  it('bảng sinh sẵn khớp công thức (D2/D1)^1,07 ở mọi cặp cự ly', () => {
    VDOT_DISTANCES_M.forEach((from, i) => {
      VDOT_DISTANCES_M.forEach((to, j) => {
        expect(RIEGEL_FACTORS[i]?.[j]).toBeCloseTo((to / from) ** 1.07, 11);
      });
    });
  });

  it('ví dụ canvas: 5K 21:05 ra HM 1:38:23,6 (tính tay 1265 × 4,666907)', () => {
    expect(riegelTimeS(5000, 1265, 21097.5)).toBeCloseTo(5903.637, 2);
  });

  it('cùng cự ly thì giữ nguyên thời gian', () => {
    expect(riegelTimeS(10000, 2700, 10000)).toBe(2700);
  });

  it('chỉ nhận cự ly chuẩn', () => {
    expect(isStandardDistance(21097.5)).toBe(true);
    expect(isStandardDistance(21100)).toBe(false);
  });
});
