import { describe, expect, it } from 'vitest';
import {
  GoalBreakdownSchema,
  GoalInputSchema,
  LocalDateSchema,
  type LocalDate,
} from '@run-planner/contracts';
import type { BenchmarkCandidate } from '../benchmark/validity';
import { ENGINE_VERSION } from '../engine-version';
import { computeGoal, GOAL_RULES, type GoalInput } from './goal';

const d = (s: string): LocalDate => LocalDateSchema.parse(s);
const TODAY = d('2026-12-19');

/** Mốc hợp lệ, chân tươi, trời mát: 5K 21:05 như canvas. */
const benchmark: BenchmarkCandidate = {
  date: d('2026-12-12'),
  distanceM: 5000,
  timeS: 1265,
  rpe: 9,
  elevationGainM: 10,
  gpsStable: true,
  temperatureC: 24,
  sleepHoursNightBefore: 7,
  legGymWithin48h: false,
};

const input = (
  over: Partial<GoalInput> = {},
  race: Partial<GoalInput['race']> = {},
): GoalInput => ({
  benchmark,
  mode: 'crazy',
  ...over,
  race: { distanceM: 10000, date: d('2027-01-10'), forecastTemperatureC: 26, ...race },
});

function okValue(i: GoalInput) {
  const r = computeGoal(i, TODAY);
  if (!r.ok) throw new Error(`mong đợi ok, nhận ${r.error}`);
  return r.value;
}

describe('computeGoal (spec §3)', () => {
  it('5K 21:05 → 10K Crazy 22 ngày: từng dòng theo quy tắc đã chốt', () => {
    const g = okValue(input());
    expect(g.daysToRace).toBe(22);
    expect(g.engineVersion).toBe(ENGINE_VERSION);
    expect(g.steps).toEqual([
      {
        code: 'CONVERSION_RIEGEL',
        // 1265 × 2,084932 = 2637,44 → làm tròn lên 2638
        deltaS: 2638,
        inputs: { fromDistanceM: 5000, toDistanceM: 10000, benchmarkTimeS: 1265, exponent: 1.06 },
        source: 'riegel-1981',
        evidence: 'research',
      },
      {
        code: 'HEAT_NOT_APPLIED',
        deltaS: 0,
        inputs: { forecastTemperatureC: 26 },
        source: 'app-rule',
        evidence: 'app_rule',
      },
      {
        code: 'PROGRESS',
        // 0,5% × 2638 = 13,19 → làm tròn xuống 5 s (không vượt trần) = 10
        deltaS: -10,
        inputs: { capFraction: 0.005, daysToRace: 22, mode: 'crazy' },
        source: 'app-rule',
        evidence: 'app_rule',
      },
    ]);
    expect(g.targetTimeS).toBe(2628);
    expect(g.levels).toEqual([
      // 2628 × 1,02 = 2680,56 → làm tròn lên 30 s = 2700; pace 270 s/km
      {
        tier: 'safe',
        timeS: 2700,
        paceSPerKm: 270,
        conditions: [{ code: 'COMPLETE_KEY_SESSIONS' }],
      },
      // 262,8 s/km → làm tròn lên 263
      {
        tier: 'target',
        timeS: 2628,
        paceSPerKm: 263,
        conditions: [{ code: 'COMPLETE_KEY_SESSIONS' }],
      },
      // 2628 × 0,985 = 2588,58 → làm tròn xuống 30 s = 2580; pace 258 s/km
      {
        tier: 'ambitious',
        timeS: 2580,
        paceSPerKm: 258,
        conditions: [
          { code: 'COMPLETE_KEY_SESSIONS' },
          { code: 'RACE_TEMPERATURE_AT_MOST', maxC: 28 },
          { code: 'HEALTHY_TAPER' },
        ],
      },
    ]);
    expect(g.notes).toEqual([]);
  });

  it('tổng các dòng luôn bằng thời gian Mục tiêu', () => {
    const g = okValue(input({}, { distanceM: 15000 }));
    expect(g.steps.reduce((s, x) => s + x.deltaS, 0)).toBe(g.targetTimeS);
  });

  it('pace của cự ly HM dùng đúng 21,0975 km (làm tròn lên)', () => {
    const g = okValue(
      input({ benchmark: { ...benchmark, distanceM: 15000, timeS: 4200 } }, { distanceM: 15000 }),
    );
    // 15K→15K: 4200 s, tiến bộ 0,5% = 21 → 20; mục tiêu 4180 → 278,67 → 279 s/km
    expect(g.levels[1].paceSPerKm).toBe(279);
  });

  it('tất định: hai lần chạy ra JSON giống hệt', () => {
    expect(JSON.stringify(computeGoal(input(), TODAY))).toBe(
      JSON.stringify(computeGoal(input(), TODAY)),
    );
  });

  describe('nhiệt ngày race: không hiệu chỉnh (Penn 2026-12-08)', () => {
    it('dự báo trên 28°C: 0 s, có ghi chú', () => {
      const g = okValue(input({}, { forecastTemperatureC: 31 }));
      expect(g.steps.find((s) => s.code === 'HEAT_NOT_APPLIED')?.deltaS).toBe(0);
      expect(g.notes).toEqual(['RACE_FORECAST_HOT']);
      expect(g.targetTimeS).toBe(2628);
    });

    it('đúng 28°C thì chưa ghi chú (ngưỡng là "trên 28°C")', () => {
      expect(okValue(input({}, { forecastTemperatureC: 28 })).notes).toEqual([]);
    });

    it('chưa có dự báo: ghi chú, không đoán', () => {
      const g = okValue(input({}, { forecastTemperatureC: undefined }));
      expect(g.steps[1]?.inputs).toEqual({ forecastTemperatureC: null });
      expect(g.notes).toEqual(['RACE_FORECAST_UNKNOWN']);
    });
  });

  describe('tiến bộ (spec §3.4)', () => {
    it('Crazy từ 28 ngày trở lên: chưa có quy tắc, không cộng và ghi chú', () => {
      const g = okValue(input({}, { date: d('2027-01-16') }));
      expect(g.daysToRace).toBe(28);
      expect(g.steps[2]?.deltaS).toBe(0);
      expect(g.notes).toContain('PROGRESS_RULE_PENDING');
    });

    it('plan thường: chưa có quy tắc, không cộng và ghi chú', () => {
      const g = okValue(input({ mode: 'standard' }));
      expect(g.steps[2]).toMatchObject({ deltaS: 0, inputs: { capFraction: 0 } });
      expect(g.notes).toContain('PROGRESS_RULE_PENDING');
    });

    it('mốc chạy lúc chân không tươi: không cộng thêm taper, trần vẫn 0,5%', () => {
      const tired = { ...benchmark, sleepHoursNightBefore: 4, legGymWithin48h: true };
      const g = okValue(input({ benchmark: tired }));
      expect(g.steps[2]?.deltaS).toBe(-10);
      expect(g.benchmarkFlags.map((f) => f.code)).toEqual(['SHORT_SLEEP', 'LEG_GYM_48H']);
    });

    it('trần Crazy là 0,5% (quy tắc app)', () => {
      expect(GOAL_RULES.crazyProgressCap).toBe(0.005);
      expect(GOAL_RULES.crazyMaxDaysForCap).toBe(27);
    });
  });

  describe('mốc thành tích (spec §2.2, tái dùng T12)', () => {
    it('mốc nóng (cờ HOT) dùng thời gian thật, chuyển cờ ra ngoài', () => {
      const g = okValue(input({ benchmark: { ...benchmark, temperatureC: 30 } }));
      expect(g.targetTimeS).toBe(2628);
      expect(g.benchmarkFlags.map((f) => f.code)).toEqual(['HOT']);
    });

    it('mốc bị chặn (TOO_HOT) thì không đặt mục tiêu', () => {
      expect(computeGoal(input({ benchmark: { ...benchmark, temperatureC: 33 } }), TODAY)).toEqual({
        ok: false,
        error: 'BENCHMARK_UNUSABLE',
      });
    });
  });

  describe('lỗi nghiệp vụ', () => {
    it('đích HM: chờ bảng sức bền', () => {
      expect(computeGoal(input({}, { distanceM: 21097.5 }), TODAY)).toEqual({
        ok: false,
        error: 'ENDURANCE_MODEL_PENDING',
      });
    });

    it('đích marathon: chờ mô hình Vickers & Vertosick', () => {
      expect(computeGoal(input({}, { distanceM: 42195 }), TODAY)).toEqual({
        ok: false,
        error: 'MARATHON_MODEL_PENDING',
      });
    });

    it('cự ly không chuẩn ở mốc hoặc đích', () => {
      expect(computeGoal(input({}, { distanceM: 8000 }), TODAY)).toEqual({
        ok: false,
        error: 'UNSUPPORTED_DISTANCE',
      });
      expect(computeGoal(input({ benchmark: { ...benchmark, distanceM: 8000 } }), TODAY)).toEqual({
        ok: false,
        error: 'UNSUPPORTED_DISTANCE',
      });
    });

    it('ngày race không sau hôm nay', () => {
      expect(computeGoal(input({}, { date: TODAY }), TODAY)).toEqual({
        ok: false,
        error: 'RACE_NOT_IN_FUTURE',
      });
    });
  });

  it('nhiệt dự báo hỏng là lỗi lập trình (Zod phải chặn ở ngoài)', () => {
    expect(() => computeGoal(input({}, { forecastTemperatureC: Number.NaN }), TODAY)).toThrow(
      RangeError,
    );
  });
});

describe('khớp contracts (T15 gửi qua API)', () => {
  it('output thật parse được bằng GoalBreakdownSchema; input mẫu qua GoalInputSchema', () => {
    const i = input(
      { benchmark: { ...benchmark, temperatureC: 30 } },
      { forecastTemperatureC: 31 },
    );
    expect(GoalInputSchema.parse(i)).toEqual(i);
    const r = computeGoal(i, TODAY);
    expect(r.ok && GoalBreakdownSchema.parse(r.value)).toEqual(r.ok && r.value);
  });
});
