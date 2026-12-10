import { describe, expect, it } from 'vitest';
import {
  GoalBreakdownSchema,
  GoalInputSchema,
  GoalStepSchema,
  LocalDateSchema,
  type LocalDate,
} from '@run-planner/contracts';
import type { BenchmarkCandidate } from '../benchmark/validity';
import { ENGINE_VERSION } from '../engine-version';
import { computeGoal, GOAL_RULES, type GoalInput } from './goal';
import { VDOT_O2_HEAT_FORECAST_DATA } from './vdot-o2-heat-data';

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
  race: { distanceM: 10000, date: d('2027-01-10'), forecastTemperatureC: 14, ...race },
});

function okValue(i: GoalInput) {
  const r = computeGoal(i, TODAY);
  if (!r.ok) throw new Error(`mong đợi ok, nhận ${r.error}`);
  return r.value;
}

describe('computeGoal (spec §3)', () => {
  it('5K 21:05 → 10K Crazy 22 ngày: từng dòng theo quy tắc đã chốt', () => {
    const g = okValue(input({}, { forecastTemperatureC: 26 }));
    expect(g.daysToRace).toBe(22);
    expect(g.engineVersion).toBe(ENGINE_VERSION);
    expect(g.steps).toEqual([
      {
        code: 'CONVERSION_RIEGEL',
        // 1265 × 2^1,07 = 2655,78 → làm tròn lên 2656
        deltaS: 2656,
        inputs: { fromDistanceM: 5000, toDistanceM: 10000, benchmarkTimeS: 1265, exponent: 1.07 },
        source: 'riegel-1981',
        evidence: 'research',
      },
      {
        code: 'HEAT_FORECAST',
        deltaS: 81,
        inputs: { forecastTemperatureC: 26, baseTimeS: 2656 },
        source: 'vdot-o2',
        evidence: 'app_rule',
      },
      {
        code: 'PROGRESS',
        // 0,5% × 2656 = 13,28 → làm tròn xuống tới giây (không vượt trần) = 13
        deltaS: -13,
        inputs: { capFraction: 0.005, daysToRace: 22, mode: 'crazy' },
        source: 'app-rule',
        evidence: 'app_rule',
      },
    ]);
    expect(g.targetTimeS).toBe(2724);
    expect(g.levels).toEqual([
      // 2724 × 1,02 → làm tròn lên bội 30 s = 2790.
      {
        tier: 'safe',
        timeS: 2790,
        paceSPerKm: 279,
        conditions: [{ code: 'COMPLETE_KEY_SESSIONS' }],
      },
      // 272,4 s/km → làm tròn lên 273.
      {
        tier: 'target',
        timeS: 2724,
        paceSPerKm: 273,
        conditions: [{ code: 'COMPLETE_KEY_SESSIONS' }],
      },
      // 2724 × 0,985 → làm tròn xuống bội 30 s = 2670.
      {
        tier: 'ambitious',
        timeS: 2670,
        paceSPerKm: 267,
        conditions: [{ code: 'COMPLETE_KEY_SESSIONS' }, { code: 'HEALTHY_TAPER' }],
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
    // 15K→15K: 4200 s, tiến bộ 0,5% = 21; mục tiêu 4179 → 278,6 → 279 s/km
    expect(g.levels[1].paceSPerKm).toBe(279);
  });

  it('mốc chậm hơn 1 s không cho mục tiêu nhanh hơn (ranh làm tròn của phần tiến bộ)', () => {
    const at = (timeS: number) =>
      okValue(input({ benchmark: { ...benchmark, distanceM: 10000, timeS } })).targetTimeS;
    // 0,5% × 1999 = 9,995 và 0,5% × 2000 = 10: làm tròn 5 s từng ra 1994 rồi 1990.
    expect(at(1999)).toBe(1990);
    expect(at(2000)).toBe(1990);
  });

  it('tất định: hai lần chạy ra JSON giống hệt', () => {
    expect(JSON.stringify(computeGoal(input(), TODAY))).toBe(
      JSON.stringify(computeGoal(input(), TODAY)),
    );
  });

  describe('nhiệt ngày race (T33)', () => {
    it('đủ 60 điểm dự báo đã xác minh bằng ảnh', () => {
      expect(VDOT_O2_HEAT_FORECAST_DATA).toHaveLength(60);
    });

    it.each(VDOT_O2_HEAT_FORECAST_DATA)(
      'khớp VDOT O2 tại %s',
      (_id, distanceM, inputTimeS, temperatureC, resultTimeS) => {
        const g = okValue(
          input(
            { mode: 'standard', benchmark: { ...benchmark, distanceM, timeS: inputTimeS } },
            { distanceM, forecastTemperatureC: temperatureC },
          ),
        );
        expect(g.targetTimeS).toBe(resultTimeS);
        expect(g.steps).toContainEqual({
          code: 'HEAT_FORECAST',
          deltaS: resultTimeS - inputTimeS,
          inputs: { forecastTemperatureC: temperatureC, baseTimeS: inputTimeS },
          source: 'vdot-o2',
          evidence: 'app_rule',
        });
      },
    );

    it('dự báo trên 28°C có hiệu chỉnh và ghi chú', () => {
      const g = okValue(input({}, { forecastTemperatureC: 31 }));
      expect(g.steps.find((s) => s.code === 'HEAT_FORECAST')?.deltaS).toBe(118);
      expect(g.notes).toEqual(['RACE_FORECAST_HOT']);
      expect(g.targetTimeS).toBe(2761);
      expect(g.levels[2].conditions).toEqual([
        { code: 'COMPLETE_KEY_SESSIONS' },
        { code: 'HEALTHY_TAPER' },
      ]);
    });

    it('dưới 15°C thì không cộng giây', () => {
      const g = okValue(input({}, { forecastTemperatureC: 14.9 }));
      expect(g.steps[1]).toMatchObject({ code: 'HEAT_NOT_APPLIED', deltaS: 0 });
      expect(g.targetTimeS).toBe(2643);
      expect(g.notes).toEqual([]);
    });

    it('25,5°C: dùng giá trị thô trước khi làm tròn số giây', () => {
      const g = okValue(input({}, { forecastTemperatureC: 25.5 }));
      expect(g.steps[1]).toMatchObject({ code: 'HEAT_FORECAST', deltaS: 77 });
    });

    it.each([35.1, 40, 60])(
      'ở %s°C dùng mức cộng của 35°C và ghi chú ngoài miền',
      (forecastTemperatureC) => {
        const baseline = okValue(input({}, { forecastTemperatureC: 35 }));
        const g = okValue(input({}, { forecastTemperatureC }));
        expect(g.targetTimeS).toBe(baseline.targetTimeS);
        expect(g.steps[1]).toMatchObject({
          code: 'HEAT_FORECAST',
          deltaS: 148,
          inputs: { forecastTemperatureC },
        });
        expect(g.notes).toEqual(['RACE_FORECAST_HOT', 'RACE_HEAT_OUTSIDE_MODEL']);
        expect(GoalBreakdownSchema.parse(g)).toEqual(g);
      },
    );

    it.each([3000, 15000, 42195])('đích %s m nằm ngoài phạm vi hiệu chỉnh', (distanceM) => {
      const g = okValue(
        input(
          { training4w: { avgWeeklyKm: 38, longestRunKm: 24 } },
          { distanceM, forecastTemperatureC: 26 },
        ),
      );
      expect(g.steps).toContainEqual({
        code: 'HEAT_NOT_APPLIED',
        deltaS: 0,
        inputs: { forecastTemperatureC: 26 },
        source: 'app-rule',
        evidence: 'app_rule',
      });
      expect(g.notes).toContain('RACE_HEAT_OUTSIDE_MODEL');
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
      expect(g.steps[2]?.deltaS).toBe(-13);
      expect(g.benchmarkFlags.map((f) => f.code)).toEqual(['SHORT_SLEEP', 'LEG_GYM_48H']);
    });

    it('ranh trần Crazy: còn 27 ngày có trừ 0,5%, còn 28 ngày thì không', () => {
      expect(GOAL_RULES.crazyProgressCap).toBe(0.005);
      expect(okValue(input({}, { date: d('2027-01-15') })).steps[2]?.deltaS).toBe(-13);
      expect(okValue(input({}, { date: d('2027-01-16') })).steps[2]?.deltaS).toBe(0);
    });
  });

  describe('mốc thành tích (spec §2.2, tái dùng T12)', () => {
    it('mốc nóng (cờ HOT) dùng thời gian thật, chuyển cờ ra ngoài', () => {
      const g = okValue(input({ benchmark: { ...benchmark, temperatureC: 30 } }));
      expect(g.targetTimeS).toBe(2643);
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
    it('đích marathon: mốc phải là 5K, 10K hoặc HM', () => {
      const r = computeGoal(
        input(
          {
            benchmark: { ...benchmark, distanceM: 3000, timeS: 740 },
            training4w: { avgWeeklyKm: 38 },
          },
          { distanceM: 42195 },
        ),
        TODAY,
      );
      expect(r).toEqual({ ok: false, error: 'MARATHON_BENCHMARK_DISTANCE' });
    });

    it('đích marathon: thiếu km tuần thì không đoán', () => {
      expect(computeGoal(input({}, { distanceM: 42195 }), TODAY)).toEqual({
        ok: false,
        error: 'MISSING_WEEKLY_KM',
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

  describe('half marathon: Riegel, không cộng sức bền (Vickers & Vertosick 2016)', () => {
    const hm = (training4w: GoalInput['training4w']) =>
      okValue(input({ training4w }, { distanceM: 21097.5 }));

    it('ví dụ canvas 5K 21:05 → HM, 38 km/tuần, chạy dài 16 km, 22 ngày', () => {
      const g = hm({ avgWeeklyKm: 38, longestRunKm: 16 });
      expect(g.steps.map((s) => [s.code, s.deltaS])).toEqual([
        ['CONVERSION_RIEGEL', 5904], // 5903,64 → làm tròn lên (1:38:24)
        ['ENDURANCE_NOT_APPLIED', 0],
        ['HEAT_NOT_APPLIED', 0],
        ['PROGRESS', -29], // 0,5% × 5904 = 29,52 → xuống tới giây
      ]);
      expect(g.steps[1]).toMatchObject({
        inputs: { avgWeeklyKm: 38, longestRunKm: 16 },
        source: 'vickers-vertosick-2016',
        evidence: 'app_rule', // "không cộng" là quyết định của app, bài chỉ cho thấy không cần
      });
      expect(g.targetTimeS).toBe(5875); // 1:37:55
      expect(g.levels.map((l) => [l.timeS, l.paceSPerKm])).toEqual([
        [6000, 285], // 5875 × 1,02 = 5992,5 → lên 30 s; 284,4 → 285 (4:45/km)
        [5875, 279], // 278,47 → 279 (4:39/km)
        [5760, 274], // 5875 × 0,985 = 5786,9 → xuống 30 s; 273,02 → 274
      ]);
      expect(g.levels[1].conditions).toEqual([
        { code: 'COMPLETE_KEY_SESSIONS' },
        { code: 'COMPLETE_LONG_RUN' },
      ]);
      expect(g.notes).toEqual([]);
    });

    it('chạy dài dưới 75% cự ly HM (15,82 km): ghi chú, không cộng giây', () => {
      const g = hm({ avgWeeklyKm: 38, longestRunKm: 15.8 });
      expect(g.notes).toEqual(['LONG_RUN_SHORT']);
      expect(g.targetTimeS).toBe(5875);
      expect(hm({ avgWeeklyKm: 38, longestRunKm: 15.83 }).notes).toEqual([]);
    });

    it('thiếu lịch sử tập: ghi chú, không đoán', () => {
      expect(hm(undefined).notes).toEqual(['TRAINING_HISTORY_UNKNOWN']);
      expect(hm(undefined).steps[1]?.inputs).toEqual({ avgWeeklyKm: null, longestRunKm: null });
    });
  });

  describe('marathon: Vickers & Vertosick 2016 Model 1', () => {
    it('5K 21:05, 38 km/tuần, chạy dài 20 km', () => {
      const g = okValue(
        input({ training4w: { avgWeeklyKm: 38, longestRunKm: 20 } }, { distanceM: 42195 }),
      );
      expect(g.steps.map((s) => [s.code, s.deltaS])).toEqual([
        ['CONVERSION_MARATHON_MODEL', 13438], // 13437,46 s → lên (3:43:58)
        ['HEAT_NOT_APPLIED', 0],
        ['PROGRESS', -67], // 0,5% × 13438 = 67,19 → xuống tới giây
      ]);
      expect(g.steps[0]).toMatchObject({
        inputs: { fromDistanceM: 5000, benchmarkTimeS: 1265, avgWeeklyKm: 38, exponent: 1.07 },
        source: 'vickers-vertosick-2016',
        evidence: 'research',
      });
      expect(g.targetTimeS).toBe(13371);
      expect(g.notes).toEqual(['LONG_RUN_SHORT']); // dưới 24 km
    });

    it('chạy dài từ 24 km thì không ghi chú; thiếu số liệu chạy dài thì ghi chú', () => {
      const at = (longestRunKm?: number) =>
        okValue(
          input(
            {
              training4w: {
                avgWeeklyKm: 50,
                ...(longestRunKm === undefined ? {} : { longestRunKm }),
              },
            },
            { distanceM: 42195 },
          ),
        ).notes;
      expect(at(24)).toEqual([]);
      expect(at(undefined)).toEqual(['TRAINING_HISTORY_UNKNOWN']);
    });
  });

  it('km tuần hoặc chạy dài hỏng là lỗi lập trình', () => {
    expect(() => computeGoal(input({ training4w: { avgWeeklyKm: -1 } }), TODAY)).toThrow(
      RangeError,
    );
    expect(() => computeGoal(input({ training4w: { longestRunKm: Number.NaN } }), TODAY)).toThrow(
      RangeError,
    );
  });

  it('nhiệt dự báo hỏng là lỗi lập trình (Zod phải chặn ở ngoài)', () => {
    expect(() => computeGoal(input({}, { forecastTemperatureC: Number.NaN }), TODAY)).toThrow(
      RangeError,
    );
  });
});

describe('khớp contracts (T15 gửi qua API)', () => {
  it('dòng nhiệt chỉ nhận dữ liệu trong miền đã đối chiếu và đúng nguồn', () => {
    const step = {
      code: 'HEAT_FORECAST',
      deltaS: 47,
      inputs: { forecastTemperatureC: 28, baseTimeS: 1309 },
      source: 'vdot-o2',
      evidence: 'app_rule',
    };
    expect(GoalStepSchema.safeParse(step).success).toBe(true);
    for (const invalid of [
      { ...step, deltaS: -1 },
      { ...step, inputs: { ...step.inputs, forecastTemperatureC: 60.1 } },
      { ...step, source: 'app-rule' },
      { ...step, evidence: 'research' },
    ]) {
      expect(GoalStepSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('input mẫu qua GoalInputSchema; output HM và marathon parse được bằng GoalBreakdownSchema', () => {
    const hm = input(
      {
        benchmark: { ...benchmark, temperatureC: 30 },
        training4w: { avgWeeklyKm: 38, longestRunKm: 15 },
      },
      { forecastTemperatureC: 31, distanceM: 21097.5 },
    );
    const marathon = input({ training4w: { avgWeeklyKm: 38 } }, { distanceM: 42195 });
    for (const i of [hm, marathon]) {
      expect(GoalInputSchema.parse(i)).toEqual(i);
      const g = okValue(i);
      expect(GoalBreakdownSchema.parse(g)).toEqual(g);
    }
  });
});
