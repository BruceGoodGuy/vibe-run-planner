import { describe, expect, it } from 'vitest';
// Công thức chỉ dùng trong test để soát chéo bảng đã sinh (Math.exp không có trong code chạy).
import { secondsFor, vdotFor } from './daniels-gilbert';
import { VDOT_DISTANCES_M, VDOT_MAX, VDOT_MIN, VDOT_TABLE } from './vdot-table';
import { VDOT_O2_POINTS } from './vdot-o2-data';
import { timeAtVdot, vdotFromPerformance } from './vdot';

describe('VDOT_TABLE', () => {
  it('đủ mọi VDOT nguyên 30–85, mỗi hàng đủ 6 cự ly', () => {
    expect(VDOT_TABLE.map((row) => row[0])).toEqual(
      Array.from({ length: VDOT_MAX - VDOT_MIN + 1 }, (_, i) => VDOT_MIN + i),
    );
    for (const row of VDOT_TABLE) expect(row).toHaveLength(1 + VDOT_DISTANCES_M.length);
  });

  it('khớp công thức Daniels & Gilbert ở mọi ô (±0,5 s do làm tròn)', () => {
    for (const [vdot, ...times] of VDOT_TABLE) {
      VDOT_DISTANCES_M.forEach((meters, i) => {
        expect(
          Math.abs((times[i] ?? 0) - secondsFor(meters, vdot)),
          `${vdot} @ ${meters}`,
        ).toBeLessThanOrEqual(0.5);
      });
    }
  });

  it('thời gian giảm ngặt khi VDOT tăng, tăng ngặt khi cự ly dài hơn', () => {
    for (let i = 1; i < VDOT_TABLE.length; i += 1) {
      const prev = VDOT_TABLE[i - 1] ?? [];
      const row = VDOT_TABLE[i] ?? [];
      for (let c = 1; c < row.length; c += 1) expect(row[c]).toBeLessThan(prev[c] ?? 0);
    }
    for (const [, ...times] of VDOT_TABLE) {
      for (let c = 1; c < times.length; c += 1) expect(times[c]).toBeGreaterThan(times[c - 1] ?? 0);
    }
  });
});

describe('vdotFromPerformance', () => {
  it('đúng hàng của bảng thì ra đúng VDOT nguyên', () => {
    for (const [vdot, ...times] of VDOT_TABLE) {
      VDOT_DISTANCES_M.forEach((distanceM, i) => {
        const result = vdotFromPerformance({ distanceM, timeS: times[i] ?? 0 });
        expect(result.ok && result.value.vdot, `${vdot} @ ${distanceM}`).toBe(vdot);
      });
    }
  });

  it('nội suy giữa hai hàng, làm tròn 1 chữ số; lệch công thức không quá 0,1', () => {
    for (const timeS of [1200, 1265, 1300, 1400, 1500]) {
      const result = vdotFromPerformance({ distanceM: 5000, timeS });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(Math.round(result.value.vdot * 10)).toBe(result.value.vdot * 10);
      expect(Math.abs(result.value.vdot - vdotFor(5000, timeS)), String(timeS)).toBeLessThanOrEqual(
        0.1,
      );
    }
  });

  it('chạy nhanh hơn thì VDOT cao hơn', () => {
    const a = vdotFromPerformance({ distanceM: 10000, timeS: 2700 });
    const b = vdotFromPerformance({ distanceM: 10000, timeS: 2600 });
    expect(a.ok && b.ok && b.value.vdot > a.value.vdot).toBe(true);
  });

  it('trả kèm nguồn cho trace', () => {
    expect(vdotFromPerformance({ distanceM: 5000, timeS: 1265 })).toEqual({
      ok: true,
      value: {
        vdot: expect.any(Number) as number,
        distanceM: 5000,
        timeS: 1265,
        source: 'daniels-gilbert-1979',
      },
    });
  });

  it.each([4000, 6000, 21097, 21100, 42000, 1609])('cự ly %i m không chuẩn: lỗi', (distanceM) => {
    expect(vdotFromPerformance({ distanceM, timeS: 1800 })).toEqual({
      ok: false,
      error: 'UNSUPPORTED_DISTANCE',
    });
  });

  it('ngoài bảng (chậm hơn VDOT 30, nhanh hơn VDOT 85): lỗi, không ngoại suy', () => {
    const slowest = VDOT_TABLE[0]?.[2] ?? 0;
    const fastest = VDOT_TABLE.at(-1)?.[2] ?? 0;
    expect(vdotFromPerformance({ distanceM: 5000, timeS: slowest + 1 })).toEqual({
      ok: false,
      error: 'VDOT_OUT_OF_RANGE',
    });
    expect(vdotFromPerformance({ distanceM: 5000, timeS: fastest - 1 })).toEqual({
      ok: false,
      error: 'VDOT_OUT_OF_RANGE',
    });
    expect(vdotFromPerformance({ distanceM: 5000, timeS: slowest }).ok).toBe(true);
    expect(vdotFromPerformance({ distanceM: 5000, timeS: fastest }).ok).toBe(true);
  });

  it('dữ liệu sai (0, âm, NaN) là lỗi lập trình: throw', () => {
    for (const timeS of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => vdotFromPerformance({ distanceM: 5000, timeS })).toThrow(RangeError);
    }
  });

  it('tất định: gọi hai lần ra cùng kết quả', () => {
    const input = { distanceM: 21097.5, timeS: 6300 };
    expect(vdotFromPerformance(input)).toStrictEqual(vdotFromPerformance(input));
  });
});

describe('đối chiếu VDOT O2 (máy tính chính thức của Daniels, 31 điểm, 2026-12-07)', () => {
  it('điểm dưới VDOT 30 (28,5): ngoài bảng', () => {
    expect(vdotFromPerformance({ distanceM: 5000, timeS: 1920 })).toEqual({
      ok: false,
      error: 'VDOT_OUT_OF_RANGE',
    });
  });

  const inTable = VDOT_O2_POINTS.filter((pt) => pt.vdot >= 30);
  it.each(inTable.map((pt, i) => [i + 1, pt] as const))(
    'điểm #%i: công thức khớp trang ±0,05; app (nội suy bảng, làm tròn) ±0,1',
    (_, pt) => {
      const r = vdotFromPerformance({ distanceM: pt.distanceM, timeS: pt.timeS });
      if (!r.ok) throw new Error(r.error);
      // Trang hiển thị 1 chữ số; app làm tròn 1 chữ số, lệch tối đa một bước làm tròn.
      expect(Math.abs(r.value.vdot - pt.vdot)).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(Math.abs(vdotFor(pt.distanceM, pt.timeS) - pt.vdot)).toBeLessThanOrEqual(0.05 + 1e-9);
    },
  );

  it('thời gian tương đương ở VDOT của trang lệch < 0,3% (VDOT trang đã làm tròn 1 chữ số)', () => {
    for (const pt of inTable) {
      VDOT_DISTANCES_M.forEach((d, i) => {
        const o2 = pt.equivalentS[i] ?? 0;
        expect(Math.abs(timeAtVdot(d, pt.vdot) - o2) / o2, `${pt.timeS}s → ${d} m`).toBeLessThan(
          0.003,
        );
      });
    }
  });
});

describe('timeAtVdot', () => {
  it('ngoài 30–85 (kể cả 85,5): lỗi lập trình', () => {
    expect(() => timeAtVdot(5000, 85.5)).toThrow(RangeError);
    expect(() => timeAtVdot(5000, 29.9)).toThrow(RangeError);
    expect(timeAtVdot(5000, 85)).toBe(VDOT_TABLE[VDOT_TABLE.length - 1]?.[2]);
  });
});
