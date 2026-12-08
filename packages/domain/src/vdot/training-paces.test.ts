import { describe, expect, it } from 'vitest';
import { paceAtFraction, secondsFor, TRAINING_FRACTIONS as F } from './daniels-gilbert';
import { PACE_VDOT_MAX, PACE_VDOT_MIN, TRAINING_PACE_TABLE } from './training-pace-table';
import { trainingPaces, type TrainingPaces } from './training-paces';
import { VDOT_O2_POINTS } from './vdot-o2-data';
import { VDOT_MAX, VDOT_MIN } from './vdot-table';

const paces = (vdot: number): TrainingPaces => {
  const r = trainingPaces(vdot);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('TRAINING_PACE_TABLE', () => {
  it('đủ VDOT 29–85 (29 cho dải của VDOT 30), pace chậm dần khi VDOT giảm', () => {
    expect(TRAINING_PACE_TABLE.map((r) => r[0])).toEqual(
      Array.from({ length: PACE_VDOT_MAX - PACE_VDOT_MIN + 1 }, (_, i) => PACE_VDOT_MIN + i),
    );
    for (let i = 1; i < TRAINING_PACE_TABLE.length; i += 1) {
      for (let c = 1; c <= 5; c += 1) {
        expect(TRAINING_PACE_TABLE[i]?.[c]).toBeLessThan(TRAINING_PACE_TABLE[i - 1]?.[c] ?? 0);
      }
    }
  });

  it('khớp công thức (bảng sinh đúng, chưa bị sửa tay): M mọi hàng, E/T/I từ VDOT 40', () => {
    for (const row of TRAINING_PACE_TABLE) {
      const v = row[0];
      expect(Math.abs(row[3] - secondsFor(42195, v) / 42.195)).toBeLessThanOrEqual(0.05);
      if (v < 40) continue;
      expect(Math.abs(row[1] - paceAtFraction(F.easySlow, v))).toBeLessThanOrEqual(0.05);
      expect(Math.abs(row[2] - paceAtFraction(F.easyFast, v))).toBeLessThanOrEqual(0.05);
      expect(Math.abs(row[4] - paceAtFraction(F.threshold, v))).toBeLessThanOrEqual(0.05);
      expect(Math.abs(row[5] - paceAtFraction(F.interval, v))).toBeLessThanOrEqual(0.05);
    }
  });
});

describe('trainingPaces đối chiếu VDOT O2 (31 điểm, 2026-12-07)', () => {
  const inRange = VDOT_O2_POINTS.filter((p) => p.vdot >= VDOT_MIN);

  it.each(inRange.map((p) => [p.vdot, p] as const))(
    'VDOT %d: E, M, T, I, R lệch trang ≤ 2 s/km',
    (_, p) => {
      const r = paces(p.vdot);
      const [eSlow, eFast, m, t, i, rep] = p.paceS;
      const got = [
        r.easy.slowS,
        r.easy.fastS,
        r.marathon.fastS,
        r.threshold.fastS,
        r.interval.fastS,
        r.repetition.fastS,
      ];
      [eSlow, eFast, m, t, i, rep].forEach((want, k) => {
        expect(Math.abs((got[k] ?? 0) - want), `cột ${k}`).toBeLessThanOrEqual(2);
      });
    },
  );
});

describe('nội suy vùng VDOT < 40 (kiểm chéo bỏ-một-điểm)', () => {
  it('bỏ từng điểm VDOT O2, nội suy từ hai điểm kề: lệch ≤ 2 s/km', () => {
    // Kiểm khả năng dự đoán GIỮA các điểm neo, không chỉ độ khớp tại điểm neo.
    const seen = new Set<number>();
    const anchors = VDOT_O2_POINTS.filter((p) => p.vdot <= 40)
      .toSorted((x, y) => x.vdot - y.vdot)
      .filter((p) => (seen.has(p.vdot) ? false : (seen.add(p.vdot), true)));
    expect(anchors.length).toBeGreaterThanOrEqual(10);
    for (let k = 1; k + 1 < anchors.length; k += 1) {
      const lo = anchors[k - 1];
      const mid = anchors[k];
      const hi = anchors[k + 1];
      if (!lo || !mid || !hi) throw new Error('thiếu điểm');
      const t = (mid.vdot - lo.vdot) / (hi.vdot - lo.vdot);
      for (const c of [0, 1, 3, 4] as const) {
        const predicted = lo.paceS[c] + t * (hi.paceS[c] - lo.paceS[c]);
        expect(Math.abs(predicted - mid.paceS[c]), `VDOT ${mid.vdot} cột ${c}`).toBeLessThanOrEqual(
          2,
        );
      }
    }
  });
});

describe('trainingPaces', () => {
  it('thứ tự E chậm > E nhanh > M > T > I > R, dải hợp lệ', () => {
    for (let v = VDOT_MIN; v <= VDOT_MAX; v += 0.5) {
      const r = paces(v);
      expect(r.easy.slowS).toBeGreaterThan(r.easy.fastS);
      expect(r.easy.fastS).toBeGreaterThan(r.marathon.fastS);
      expect(r.marathon.fastS).toBeGreaterThan(r.threshold.fastS);
      expect(r.threshold.fastS).toBeGreaterThan(r.interval.fastS);
      expect(r.interval.fastS).toBeGreaterThan(r.repetition.fastS);
      for (const z of [r.marathon, r.threshold, r.interval, r.repetition]) {
        expect(z.slowS).toBeGreaterThanOrEqual(z.fastS);
        expect(Number.isInteger(z.fastS) && Number.isInteger(z.slowS)).toBe(true);
      }
    }
  });

  it('R = I − 15 s/km', () => {
    const r = paces(50);
    expect(r.interval.fastS - r.repetition.fastS).toBe(15);
  });

  it('ngoài VDOT 30–85: lỗi; NaN là lỗi lập trình', () => {
    expect(trainingPaces(29.9)).toEqual({ ok: false, error: 'VDOT_OUT_OF_RANGE' });
    expect(trainingPaces(85.1)).toEqual({ ok: false, error: 'VDOT_OUT_OF_RANGE' });
    expect(() => trainingPaces(Number.NaN)).toThrow(RangeError);
    expect(paces(85).vdot).toBe(85);
  });

  it('tất định', () => {
    expect(trainingPaces(47.3)).toStrictEqual(trainingPaces(47.3));
  });
});
