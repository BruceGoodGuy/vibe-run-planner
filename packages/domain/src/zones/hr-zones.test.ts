import { describe, expect, it } from 'vitest';
import { hrZones } from './hr-zones';

describe('hrZones', () => {
  it('chỉ có HRmax: bảng Daniels, làm tròn vào trong dải', () => {
    // 190 × 65% = 123,5 → 124; 79% = 150,1 → 150; 80% = 152; 90% = 171; 88% = 167,2 → 168;
    // 92% = 174,8 → 174; 98% = 186,2 → 187; 100% = 190.
    expect(hrZones({ measuredHrMax: 190 })).toEqual({
      ok: true,
      value: {
        basis: 'hrmax',
        referenceBpm: 190,
        source: 'daniels-hrmax',
        unverifiedSource: true,
        zones: [
          { name: 'E', pctMin: 65, pctMax: 79, minBpm: 124, maxBpm: 150, gradeByHr: true },
          { name: 'M', pctMin: 80, pctMax: 90, minBpm: 152, maxBpm: 171, gradeByHr: true },
          { name: 'T', pctMin: 88, pctMax: 92, minBpm: 168, maxBpm: 174, gradeByHr: true },
          { name: 'I', pctMin: 98, pctMax: 100, minBpm: 187, maxBpm: 190, gradeByHr: false },
        ],
      },
    });
  });

  it('có LTHR: bảng Friel, dải liền nhau, ưu tiên hơn HRmax', () => {
    // 170 × 85% = 144,5 → 145; 90% = 153; 95% = 161,5 → 162; 100% = 170.
    const result = hrZones({ lthr: 170, measuredHrMax: 190 });
    expect(result).toEqual({
      ok: true,
      value: {
        basis: 'lthr',
        referenceBpm: 170,
        source: 'friel-lthr',
        unverifiedSource: false,
        zones: [
          { name: 'Z1', pctMin: null, pctMax: 85, minBpm: null, maxBpm: 144, gradeByHr: true },
          { name: 'Z2', pctMin: 85, pctMax: 90, minBpm: 145, maxBpm: 152, gradeByHr: true },
          { name: 'Z3', pctMin: 90, pctMax: 95, minBpm: 153, maxBpm: 161, gradeByHr: true },
          { name: 'Z4', pctMin: 95, pctMax: 100, minBpm: 162, maxBpm: 169, gradeByHr: true },
          { name: 'Z5', pctMin: 100, pctMax: null, minBpm: 170, maxBpm: null, gradeByHr: true },
        ],
      },
    });
  });

  it('dải Friel liền nhau, không hở không chồng ở mọi LTHR', () => {
    for (let lthr = 80; lthr <= 220; lthr += 1) {
      const result = hrZones({ lthr });
      if (!result.ok) throw new Error('phải ok');
      const zones = result.value.zones;
      for (let i = 1; i < zones.length; i += 1) {
        expect(zones[i]?.minBpm, `${lthr}`).toBe((zones[i - 1]?.maxBpm ?? 0) + 1);
      }
    }
  });

  it('không có HRmax đo được lẫn LTHR: lỗi, không đoán (không có 220 − tuổi)', () => {
    expect(hrZones({})).toEqual({ ok: false, error: 'MISSING_HR_REFERENCE' });
  });

  it('bpm sai là lỗi lập trình: throw', () => {
    for (const bad of [0, 99, 231, 180.5, Number.NaN]) {
      expect(() => hrZones({ measuredHrMax: bad })).toThrow(RangeError);
    }
    expect(() => hrZones({ lthr: 79 })).toThrow(RangeError);
  });

  it('tất định', () => {
    expect(hrZones({ measuredHrMax: 187 })).toStrictEqual(hrZones({ measuredHrMax: 187 }));
  });
});
