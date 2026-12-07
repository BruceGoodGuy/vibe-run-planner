import { describe, expect, it } from 'vitest';
import { HEAT_GROUPS } from './heat-adjustment';
import { normalizeForHeat, quadraticCoefficient } from './normalize';

// Mốc HM rất nhanh (1:15:00, tương đương marathon nhanh hơn nhóm P1) và rất chậm (2:20:00,
// chậm hơn nhóm Q3): hai mốc này lấy đúng một nhóm biên, nên kiểm được số của bảng.
const FAST = { distanceM: 21097.5, timeS: 4500 };
const SLOW = { distanceM: 21097.5, timeS: 8400 };
const MID = { distanceM: 21097.5, timeS: 6300 };
const P1 = HEAT_GROUPS[0];
const Q3 = HEAT_GROUPS[3];

const lossAt = (perf: { distanceM: number; timeS: number }, t: number) => {
  const r = normalizeForHeat(perf, t);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('bảng nhiệt (El Helou 2012, Table S3, nam)', () => {
  it('bốn nhóm, tốc độ giảm dần, % mất tốc độ tăng theo nhiệt và nhóm chậm mất nhiều hơn', () => {
    expect(HEAT_GROUPS.map((g) => g.level)).toEqual(['P1', 'Q1', 'Median', 'Q3']);
    for (let i = 1; i < HEAT_GROUPS.length; i += 1) {
      const prev = HEAT_GROUPS[i - 1];
      const cur = HEAT_GROUPS[i];
      expect(cur?.speedMps).toBeLessThan(prev?.speedMps ?? 0);
      for (let s = 1; s < 5; s += 1) {
        expect(cur?.speedLossPct[s]).toBeGreaterThan(prev?.speedLossPct[s] ?? 0);
      }
    }
    for (const g of HEAT_GROUPS) {
      for (let s = 1; s < 5; s += 1) {
        expect(g.speedLossPct[s]).toBeGreaterThan(g.speedLossPct[s - 1] ?? 0);
      }
    }
  });
});

describe('normalizeForHeat', () => {
  it('không nóng hơn tối ưu: không hiệu chỉnh', () => {
    const r = lossAt(FAST, P1?.optimumC ?? 0);
    expect(r).toMatchObject({ timeS: 4500, speedLossPct: 0, coefficient: 0 });
    expect(lossAt(SLOW, -5).timeS).toBe(8400); // lạnh hơn tối ưu cũng không hiệu chỉnh
  });

  it('nhóm P1 ở tối ưu + 10°C: đúng 1,44% của bảng', () => {
    const r = lossAt(FAST, (P1?.optimumC ?? 0) + 10);
    expect(r.speedLossPct).toBe(1.44);
    expect(r.timeS).toBe(Math.round(4500 * (1 - 0.0144) * 10) / 10);
  });

  it('nhóm Q3 ở tối ưu + 20°C: đúng 21,42%, chưa phải ngoại suy', () => {
    const r = lossAt(SLOW, (Q3?.optimumC ?? 0) + 20);
    expect(r).toMatchObject({ speedLossPct: 21.42, extrapolated: false });
  });

  it('nội suy theo nhiệt: giữa hai bước của bảng', () => {
    const r = lossAt(FAST, (P1?.optimumC ?? 0) + 7.5); // giữa 0,36 và 1,44
    expect(r.speedLossPct).toBe(0.9);
  });

  it('cùng khoảng cách trên nhiệt độ tối ưu: nhóm chậm bị hiệu chỉnh nhiều hơn', () => {
    // Theo nhiệt độ tuyệt đối thì không luôn đúng: nhóm chậm có nhiệt độ tối ưu cao hơn
    // (Q3 7,42°C so với Median 6,24°C), nên ở 22°C Q3 mất 10,47% còn Median mất 10,55%.
    for (const above of [5, 10, 15, 20]) {
      const fast = lossAt(FAST, (P1?.optimumC ?? 0) + above).speedLossPct;
      const slow = lossAt(SLOW, (Q3?.optimumC ?? 0) + above).speedLossPct;
      expect(slow, String(above)).toBeGreaterThan(fast);
    }
    expect(lossAt(SLOW, 22).speedLossPct).toBeGreaterThan(lossAt(FAST, 22).speedLossPct);
  });

  it('cùng người: càng nóng càng hiệu chỉnh nhiều', () => {
    const temps = [10, 15, 20, 23].map((t) => lossAt(MID, t).speedLossPct);
    for (let i = 1; i < temps.length; i += 1) expect(temps[i]).toBeGreaterThan(temps[i - 1] ?? 0);
  });

  it('hệ số khớp spec §11.2: thời gian ÷ (1 + hệ số)', () => {
    const r = lossAt(MID, 22);
    expect(r.speedLossPct).toBeGreaterThan(0);
    expect(Math.abs(6300 / (1 + r.coefficient) - r.timeS)).toBeLessThan(0.5);
    expect(r.source).toBe('el-helou-2012-table-s3-men');
  });

  it('mốc ngắn hơn HM: không hiệu chỉnh, giữ thời gian thật (Penn duyệt 2026-12-07)', () => {
    for (const perf of [
      { distanceM: 3000, timeS: 780 },
      { distanceM: 5000, timeS: 1500 },
      { distanceM: 10000, timeS: 3000 },
      { distanceM: 15000, timeS: 4800 },
    ]) {
      expect(lossAt(perf, 30)).toMatchObject({
        timeS: perf.timeS,
        speedLossPct: 0,
        coefficient: 0,
        applied: false,
      });
    }
    expect(lossAt(FAST, 20).applied).toBe(true);
  });

  it('HM gắn cờ ngoại suy theo cự ly, marathon thì không', () => {
    expect(lossAt(FAST, 20).distanceExtrapolated).toBe(true);
    expect(lossAt({ distanceM: 42195, timeS: 12000 }, 20).distanceExtrapolated).toBe(false);
  });

  it('cự ly không chuẩn: trả lỗi của VDOT', () => {
    expect(normalizeForHeat({ distanceM: 4000, timeS: 1000 }, 25)).toEqual({
      ok: false,
      error: 'UNSUPPORTED_DISTANCE',
    });
  });

  it('nhiệt độ NaN là lỗi lập trình', () => {
    expect(() => normalizeForHeat(FAST, Number.NaN)).toThrow(RangeError);
  });

  it('tất định', () => {
    expect(normalizeForHeat(SLOW, 21.3)).toStrictEqual(normalizeForHeat(SLOW, 21.3));
  });

  it('nóng hơn tối ưu quá 20°C: ngoại suy bậc hai, liên tục, tăng dần, gắn cờ', () => {
    const base = (P1?.optimumC ?? 0) + 20;
    const atEdge = lossAt(FAST, base);
    const justAbove = lossAt(FAST, base + 0.01);
    expect(atEdge.extrapolated).toBe(false);
    expect(justAbove.extrapolated).toBe(true);
    expect(justAbove.speedLossPct - atEdge.speedLossPct).toBeLessThan(0.02); // không nhảy bậc
    const losses = [24, 26, 28, 30, 32].map((t) => lossAt(FAST, t).speedLossPct);
    for (let k = 1; k < losses.length; k += 1) {
      expect(losses[k]).toBeGreaterThan(losses[k - 1] ?? 0);
    }
  });

  it('ngoại suy: L(20) + a·(Δ² − 400), a là độ dốc theo Δ² của đoạn 15→20°C', () => {
    // P1: a = (6 − 3,29) / (400 − 225); Δ = 25 → 6 + a·225 = 9,484...
    expect(quadraticCoefficient(P1!)).toBeCloseTo(2.71 / 175, 10);
    const r = lossAt(FAST, (P1?.optimumC ?? 0) + 25);
    expect(r.speedLossPct).toBe(Math.round((6 + (2.71 / 175) * 225) * 100) / 100);
    expect(r.extrapolated).toBe(true);
    // Mỗi nhóm: a dương, nên phần ngoại suy tăng dần
    for (const g of HEAT_GROUPS) expect(quadraticCoefficient(g), g.level).toBeGreaterThan(0);
  });

  it('trên 32°C: không ngoại suy nữa', () => {
    expect(lossAt(SLOW, 32).extrapolated).toBe(true);
    expect(normalizeForHeat(SLOW, 32.1)).toEqual({ ok: false, error: 'HEAT_BEYOND_DATA' });
  });
});
