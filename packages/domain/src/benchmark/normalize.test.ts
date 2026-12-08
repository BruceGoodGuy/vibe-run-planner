import { describe, expect, it } from 'vitest';
import {
  HEAT_OBSERVED_MAX_C,
  HEAT_REFERENCES,
  HEAT_TABLES,
  type HeatReference,
} from './heat-adjustment';
import { normalizeForHeat, quadraticCoefficient } from './normalize';

// Mốc HM rất nhanh (1:15:00, tương đương marathon nhanh hơn nhóm P1 của cả hai bảng) và rất chậm
// (2:20:00, chậm hơn nhóm Q3 của bảng nam): các mốc này lấy đúng một nhóm biên, nên kiểm được số
// của bảng.
const FAST = { distanceM: 21097.5, timeS: 4500 };
const SLOW = { distanceM: 21097.5, timeS: 8400 };
const MID = { distanceM: 21097.5, timeS: 6300 };
const MEN = HEAT_TABLES.men.groups;
const WOMEN = HEAT_TABLES.women.groups;
const P1 = MEN[0];
const Q3 = MEN[3];
const W_P1 = WOMEN[0];

const lossAt = (
  perf: { distanceM: number; timeS: number },
  temperatureC: number,
  heatReference: HeatReference = 'men',
) => {
  const r = normalizeForHeat(perf, { temperatureC, heatReference });
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('bảng nhiệt (El Helou 2012, Table S3, nam và nữ)', () => {
  it.each(HEAT_REFERENCES)('%s: bốn nhóm, tốc độ giảm dần, % mất tốc độ tăng theo nhiệt', (ref) => {
    const groups = HEAT_TABLES[ref].groups;
    expect(groups.map((g) => g.level)).toEqual(['P1', 'Q1', 'Median', 'Q3']);
    for (let i = 1; i < groups.length; i += 1) {
      expect(groups[i]?.speedMps).toBeLessThan(groups[i - 1]?.speedMps ?? 0);
    }
    for (const g of groups) {
      for (let s = 1; s < 5; s += 1) {
        expect(g.speedLossPct[s]).toBeGreaterThan(g.speedLossPct[s - 1] ?? 0);
      }
    }
  });

  it('số mốc khớp Table S3 (đối chiếu DOCX gốc 2026-12-08)', () => {
    expect(HEAT_TABLES.men.groups.map((g) => [g.optimumC, g.speedLossPct[4]])).toEqual([
      [3.81, 6],
      [6.02, 15.03],
      [6.24, 17.73],
      [7.42, 21.42],
    ]);
    expect(HEAT_TABLES.women.groups.map((g) => [g.optimumC, g.speedLossPct[4]])).toEqual([
      [9.91, 13.47],
      [6.85, 11.18],
      [6.75, 12.43],
      [7.35, 13.85],
    ]);
  });
});

describe('normalizeForHeat', () => {
  it('không nóng hơn tối ưu: không hiệu chỉnh', () => {
    const r = lossAt(FAST, P1?.optimumC ?? 0);
    expect(r).toMatchObject({ timeS: 4500, speedLossPct: 0, coefficient: 0 });
    expect(lossAt(SLOW, -5).timeS).toBe(8400); // lạnh hơn tối ưu cũng không hiệu chỉnh
  });

  it('nhóm P1 nam ở tối ưu + 10°C: đúng 1,44% của bảng', () => {
    const r = lossAt(FAST, (P1?.optimumC ?? 0) + 10);
    expect(r.speedLossPct).toBe(1.44);
    expect(r.timeS).toBe(Math.round(4500 * (1 - 0.0144) * 10) / 10);
  });

  it('nhóm P1 nữ ở tối ưu + 10°C: đúng 3,06% của bảng nữ', () => {
    const r = lossAt(FAST, (W_P1?.optimumC ?? 0) + 10, 'women');
    expect(r).toMatchObject({
      speedLossPct: 3.06,
      heatReference: 'women',
      source: 'el-helou-2012-table-s3-women',
    });
  });

  it('nam và nữ dùng hai bảng khác nhau: cùng mốc, cùng nhiệt cho kết quả khác', () => {
    const men = lossAt(FAST, 20, 'men');
    const women = lossAt(FAST, 20, 'women');
    expect(men.source).toBe('el-helou-2012-table-s3-men');
    expect(women.source).toBe('el-helou-2012-table-s3-women');
    expect(men.speedLossPct).not.toBe(women.speedLossPct);
  });

  it('nhóm Q3 nam ở tối ưu + 20°C (27,42°C): đúng 21,42%, gắn cờ vì trên 25,2°C đã đo', () => {
    const r = lossAt(SLOW, (Q3?.optimumC ?? 0) + 20);
    expect(r).toMatchObject({ speedLossPct: 21.42, extrapolated: true });
  });

  it('cờ ngoại suy bật ngay khi nóng hơn 25,2°C (mức cao nhất thực đo)', () => {
    expect(lossAt(SLOW, HEAT_OBSERVED_MAX_C).extrapolated).toBe(false);
    expect(lossAt(SLOW, HEAT_OBSERVED_MAX_C + 0.1).extrapolated).toBe(true);
  });

  it('nội suy theo nhiệt: giữa hai bước của bảng', () => {
    const r = lossAt(FAST, (P1?.optimumC ?? 0) + 7.5); // giữa 0,36 và 1,44
    expect(r.speedLossPct).toBe(0.9);
  });

  it('cùng người: càng nóng càng hiệu chỉnh nhiều', () => {
    for (const ref of HEAT_REFERENCES) {
      const temps = [10, 15, 20, 23].map((t) => lossAt(MID, t, ref).speedLossPct);
      for (let i = 1; i < temps.length; i += 1) {
        expect(temps[i], ref).toBeGreaterThan(temps[i - 1] ?? 0);
      }
    }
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
    expect(
      normalizeForHeat(
        { distanceM: 4000, timeS: 1000 },
        { temperatureC: 25, heatReference: 'men' },
      ),
    ).toEqual({ ok: false, error: 'UNSUPPORTED_DISTANCE' });
  });

  it('nhiệt độ NaN hoặc heatReference lạ là lỗi lập trình', () => {
    expect(() =>
      normalizeForHeat(FAST, { temperatureC: Number.NaN, heatReference: 'men' }),
    ).toThrow(RangeError);
    expect(() =>
      normalizeForHeat(FAST, {
        temperatureC: 20,
        heatReference: 'other' as unknown as HeatReference,
      }),
    ).toThrow(RangeError);
    expect(() =>
      normalizeForHeat(
        { distanceM: 5000, timeS: 1500 },
        { temperatureC: 20, heatReference: 'toString' as unknown as HeatReference },
      ),
    ).toThrow(RangeError);
  });

  it('tất định', () => {
    const c = { temperatureC: 21.3, heatReference: 'women' } as const;
    expect(normalizeForHeat(SLOW, c)).toStrictEqual(normalizeForHeat(SLOW, c));
  });

  it('nóng hơn tối ưu quá 20°C: ngoại suy bậc hai, liên tục, tăng dần, gắn cờ', () => {
    const base = (P1?.optimumC ?? 0) + 20; // 23,81°C, dưới 25,2°C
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
    // P1 nam: a = (6 − 3,29) / (400 − 225); Δ = 25 → 6 + a·225 = 9,484...
    expect(quadraticCoefficient(P1!)).toBeCloseTo(2.71 / 175, 10);
    const r = lossAt(FAST, (P1?.optimumC ?? 0) + 25);
    expect(r.speedLossPct).toBe(Math.round((6 + (2.71 / 175) * 225) * 100) / 100);
    expect(r.extrapolated).toBe(true);
    for (const ref of HEAT_REFERENCES) {
      for (const g of HEAT_TABLES[ref].groups) {
        expect(quadraticCoefficient(g), `${ref} ${g.level}`).toBeGreaterThan(0);
      }
    }
  });

  it('bảng nữ: cờ 25,2°C và ngoại suy bậc hai của nhóm P1 nữ', () => {
    expect(lossAt(FAST, HEAT_OBSERVED_MAX_C, 'women').extrapolated).toBe(false);
    expect(lossAt(FAST, HEAT_OBSERVED_MAX_C + 0.1, 'women').extrapolated).toBe(true);
    // P1 nữ: a = (13,47 − 7,16) / 175; ở 31,91°C (Δ = 22): 13,47 + a·(484 − 400)
    const r = lossAt(FAST, (W_P1?.optimumC ?? 0) + 22, 'women');
    expect(r.speedLossPct).toBe(Math.round((13.47 + (6.31 / 175) * 84) * 100) / 100);
  });

  it('trên 32°C: không ngoại suy nữa', () => {
    expect(lossAt(SLOW, 32).extrapolated).toBe(true);
    expect(normalizeForHeat(SLOW, { temperatureC: 32.1, heatReference: 'men' })).toEqual({
      ok: false,
      error: 'HEAT_BEYOND_DATA',
    });
  });
});
