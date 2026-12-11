import { LocalDateSchema, type LocalDate } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { checkBenchmarkValidity, type BenchmarkCandidate, type FlagCode } from './validity';

const d = (s: string): LocalDate => LocalDateSchema.parse(s);
// Ngày mẫu: thứ Năm 17/12/2026 (docs/TESTING.md).
const TODAY = d('2026-12-17');

/** Buổi test 5K hợp lệ hoàn toàn: không cờ nào. */
const GOOD: BenchmarkCandidate = {
  date: d('2026-12-10'),
  distanceM: 5000,
  timeS: 1265,
  rpe: 9,
  temperatureC: 24,
  elevationGainM: 10,
  gpsStable: true,
  sleepHoursNightBefore: 7,
  legGymWithin48h: false,
};

const check = (over: Partial<BenchmarkCandidate>) =>
  checkBenchmarkValidity({ ...GOOD, ...over }, TODAY);
const codes = (over: Partial<BenchmarkCandidate>): FlagCode[] =>
  check(over).flags.map((f) => f.code);

describe('checkBenchmarkValidity', () => {
  it('buổi hợp lệ: dùng được, không cờ', () => {
    expect(check({})).toEqual({ usable: true, flags: [] });
  });

  describe('hết sức (RPE ≥ 9 hoặc HR nửa sau ≥ 90% HRmax đo được)', () => {
    it('chỉ dùng xác nhận của Penn khi thiếu cả RPE và tỉ lệ HR', () => {
      const confirmed = { effortConfirmedByPenn: true } as const;
      expect(codes({ ...confirmed, rpe: undefined })).toEqual([]);
      expect(codes({ ...confirmed, rpe: 6 })).toEqual(['NOT_MAX_EFFORT']);
      expect(
        codes({ ...confirmed, rpe: undefined, secondHalfAvgHr: 170, measuredHrMax: 200 }),
      ).toEqual(['NOT_MAX_EFFORT']);
    });

    it('RPE đúng ngưỡng 9 thì đạt, 8 thì không', () => {
      expect(codes({ rpe: 9 })).toEqual([]);
      expect(check({ rpe: 8 })).toMatchObject({
        usable: false,
        flags: [{ code: 'NOT_MAX_EFFORT', severity: 'block', actual: 8, threshold: 9 }],
      });
    });

    it('RPE thấp nhưng HR nửa sau đúng 90% HRmax thì đạt', () => {
      expect(codes({ rpe: 7, secondHalfAvgHr: 171, measuredHrMax: 190 })).toEqual([]);
      expect(codes({ rpe: 7, secondHalfAvgHr: 170, measuredHrMax: 190 })).toEqual([
        'NOT_MAX_EFFORT',
      ]);
    });

    it('không có RPE, chỉ có HR đủ: đạt', () => {
      expect(codes({ rpe: undefined, secondHalfAvgHr: 180, measuredHrMax: 190 })).toEqual([]);
    });

    it('thiếu cả RPE lẫn số liệu HR: block, actual null (không đoán)', () => {
      expect(check({ rpe: undefined }).flags).toEqual([
        { code: 'NOT_MAX_EFFORT', severity: 'block', actual: null, threshold: 9 },
      ]);
      expect(codes({ rpe: undefined, secondHalfAvgHr: 180 })).toEqual(['NOT_MAX_EFFORT']);
    });
  });

  describe('leo dốc (< 30 m mỗi 5 km)', () => {
    it('quy theo cự ly: 10K leo 59 m đạt, 60 m bị chặn', () => {
      expect(codes({ distanceM: 10000, elevationGainM: 59 })).toEqual([]);
      expect(check({ distanceM: 10000, elevationGainM: 60 }).flags).toEqual([
        { code: 'HILLY', severity: 'block', actual: 30, threshold: 30 },
      ]);
    });

    it('thiếu số liệu leo dốc: block', () => {
      expect(check({ elevationGainM: undefined }).flags).toEqual([
        { code: 'HILLY', severity: 'block', actual: null, threshold: 30 },
      ]);
    });
  });

  describe('GPS', () => {
    it('GPS không ổn định nhưng đã đo chuẩn: đạt', () => {
      expect(codes({ gpsStable: false, distanceCertified: true })).toEqual([]);
    });

    it('GPS không ổn định hoặc không rõ, chưa đo chuẩn: block', () => {
      expect(codes({ gpsStable: false })).toEqual(['GPS_UNRELIABLE']);
      expect(codes({ gpsStable: undefined })).toEqual(['GPS_UNRELIABLE']);
    });
  });

  describe('cự ly và thời điểm (spec §1.1)', () => {
    it('từ 3 km trở lên', () => {
      expect(codes({ distanceM: 3000, elevationGainM: 0 })).toEqual([]);
      expect(codes({ distanceM: 2999, elevationGainM: 0 })).toEqual(['TOO_SHORT']);
    });

    it('không cũ hơn 6 tuần: đúng 42 ngày đạt, 43 ngày bị chặn', () => {
      expect(codes({ date: d('2026-11-05') })).toEqual([]);
      expect(check({ date: d('2026-11-04') }).flags).toEqual([
        { code: 'STALE', severity: 'block', actual: '2026-11-04', threshold: '2026-11-05' },
      ]);
    });

    it('ngày trong tương lai: block', () => {
      expect(codes({ date: d('2026-12-18') })).toEqual(['IN_FUTURE']);
      expect(codes({ date: TODAY })).toEqual([]);
    });
  });

  describe('điều kiện gắn cờ nhưng vẫn dùng được', () => {
    it('nhiệt: 28°C đạt, trên 28°C gắn cờ HOT, vẫn usable', () => {
      expect(codes({ temperatureC: 28 })).toEqual([]);
      expect(check({ temperatureC: 28.5 })).toEqual({
        usable: true,
        flags: [{ code: 'HOT', severity: 'warn', actual: 28.5, threshold: 28 }],
      });
    });

    it('thiếu nhiệt độ: warn TEMPERATURE_UNKNOWN', () => {
      expect(check({ temperatureC: undefined })).toMatchObject({
        usable: true,
        flags: [{ code: 'TEMPERATURE_UNKNOWN', severity: 'warn', actual: null }],
      });
    });

    it('ngủ: đúng 6 giờ đạt, ít hơn hoặc không rõ thì warn', () => {
      expect(codes({ sleepHoursNightBefore: 6 })).toEqual([]);
      expect(check({ sleepHoursNightBefore: 5.9 })).toMatchObject({
        usable: true,
        flags: [{ code: 'SHORT_SLEEP' }],
      });
      expect(check({ sleepHoursNightBefore: undefined }).flags).toEqual([
        { code: 'SHORT_SLEEP', severity: 'warn', actual: null, threshold: 6 },
      ]);
    });

    it('gym chân trong 48 giờ hoặc không rõ: warn', () => {
      expect(check({ legGymWithin48h: true })).toMatchObject({
        usable: true,
        flags: [{ code: 'LEG_GYM_48H' }],
      });
      expect(codes({ legGymWithin48h: undefined })).toEqual(['LEG_GYM_48H']);
    });
  });

  it('gom mọi cờ, block thắng warn', () => {
    const result = checkBenchmarkValidity(
      { date: d('2026-10-01'), distanceM: 2000, timeS: 500 },
      TODAY,
    );
    expect(result.usable).toBe(false);
    expect(result.flags.map((f) => f.code).sort()).toEqual(
      [
        'GPS_UNRELIABLE',
        'HILLY',
        'LEG_GYM_48H',
        'NOT_MAX_EFFORT',
        'SHORT_SLEEP',
        'STALE',
        'TEMPERATURE_UNKNOWN',
        'TOO_SHORT',
      ].sort(),
    );
  });

  it('dữ liệu sai là lỗi lập trình: throw', () => {
    expect(() => check({ distanceM: 0 })).toThrow(RangeError);
    expect(() => check({ timeS: Number.NaN })).toThrow(RangeError);
  });

  it('tất định', () => {
    expect(check({ rpe: undefined })).toStrictEqual(check({ rpe: undefined }));
  });

  it.each([
    ['distanceM', Number.POSITIVE_INFINITY],
    ['timeS', Number.NaN],
    ['rpe', 50],
    ['rpe', Number.NaN],
    ['elevationGainM', -10],
    ['elevationGainM', Number.NaN],
    ['temperatureC', Number.NaN],
    ['sleepHoursNightBefore', Number.NaN],
    ['secondHalfAvgHr', -1],
    ['measuredHrMax', Number.POSITIVE_INFINITY],
  ] as const)('dữ liệu hỏng %s = %d: lỗi lập trình, không lọt qua cổng', (field, value) => {
    expect(() => check({ [field]: value })).toThrow(RangeError);
  });

  it('nóng quá 32°C: chặn (TOO_HOT)', () => {
    expect(check({ temperatureC: 35 })).toEqual({
      usable: false,
      flags: [{ code: 'TOO_HOT', severity: 'block', actual: 35, threshold: 32 }],
    });
    expect(codes({ temperatureC: 32 })).toEqual(['HOT']);
  });

  it('chỉ có HR mà chưa đạt: evidence là tỉ lệ HR, ngưỡng 0,9', () => {
    const f = check({ rpe: undefined, secondHalfAvgHr: 170, measuredHrMax: 200 }).flags;
    expect(f).toContainEqual({
      code: 'NOT_MAX_EFFORT',
      severity: 'block',
      actual: 0.85,
      threshold: 0.9,
    });
  });

  it('thông điệp lỗi không nhúng giá trị', () => {
    expect(() => check({ rpe: 77 })).toThrow(/^checkBenchmarkValidity: rpe không hợp lệ$/);
  });
});
