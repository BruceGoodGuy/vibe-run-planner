import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GoalBreakdownSchema, LocalDateSchema, type LocalDate } from '@run-planner/contracts';
import { addDays } from '../local-date';
import { computeGoal, GOAL_RULES, type GoalInput } from './goal';
import { isMarathonModelBenchmark } from './marathon';

// 1000 lần thay vì 100 mặc định: lỗi ranh làm tròn chỉ hiện ở vài điểm hiếm.
const RUNS = { numRuns: 1000 };

const TODAY: LocalDate = LocalDateSchema.parse('2026-12-19');
const TARGETS = [3000, 5000, 10000, 15000, 21097.5, 42195] as const;
const BENCHMARKS = [3000, 5000, 10000, 15000, 21097.5, 42195] as const;

const arbInput = fc.record({
  benchmarkM: fc.constantFrom(...BENCHMARKS),
  /** Tốc độ mốc 2:30–10:00 mỗi km, đủ rộng cho mọi người dùng. */
  secPerKm: fc.integer({ min: 150, max: 600 }),
  targetM: fc.constantFrom(...TARGETS),
  daysToRace: fc.integer({ min: 1, max: 200 }),
  mode: fc.constantFrom('crazy' as const, 'standard' as const),
  forecast: fc.option(fc.integer({ min: -10, max: 45 }), { nil: undefined }),
  weeklyKm: fc.integer({ min: 0, max: 160 }),
  longestKm: fc.integer({ min: 0, max: 42 }),
});

type Arb = typeof arbInput extends fc.Arbitrary<infer T> ? T : never;

function toInput(a: Arb, timeS = Math.round((a.secPerKm * a.benchmarkM) / 1000)): GoalInput {
  return {
    benchmark: {
      date: addDays(TODAY, -3),
      distanceM: a.benchmarkM,
      timeS,
      rpe: 9,
      elevationGainM: 0,
      gpsStable: true,
      temperatureC: 20,
      sleepHoursNightBefore: 8,
      legGymWithin48h: false,
    },
    race: {
      distanceM: a.targetM,
      date: addDays(TODAY, a.daysToRace),
      ...(a.forecast === undefined ? {} : { forecastTemperatureC: a.forecast }),
    },
    mode: a.mode,
    training4w: { avgWeeklyKm: a.weeklyKm, longestRunKm: a.longestKm },
  };
}

/** Marathon chỉ nhận mốc 5K/10K/HM (MARATHON_BENCHMARK_DISTANCE có test riêng). */
const supported = (a: Arb) => a.targetM !== 42195 || isMarathonModelBenchmark(a.benchmarkM);

function run(i: GoalInput) {
  const r = computeGoal(i, TODAY);
  if (!r.ok) throw new Error(`mong đợi ok, nhận ${r.error}`);
  return r.value;
}

describe('computeGoal: tính chất', () => {
  it('Tham vọng ≤ Mục tiêu ≤ An toàn, pace cùng thứ tự', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        fc.pre(supported(a));
        const [safe, target, ambitious] = run(toInput(a)).levels;
        expect(ambitious.timeS).toBeLessThanOrEqual(target.timeS);
        expect(target.timeS).toBeLessThanOrEqual(safe.timeS);
        expect(ambitious.paceSPerKm).toBeLessThanOrEqual(target.paceSPerKm);
        expect(target.paceSPerKm).toBeLessThanOrEqual(safe.paceSPerKm);
      }),
      RUNS,
    );
  });

  it('khớp GoalBreakdownSchema; tổng các dòng bằng Mục tiêu; mọi số là số nguyên giây', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        fc.pre(supported(a));
        const g = run(toInput(a));
        // Mọi nhánh (mã dòng, ghi chú, nguồn) phải khớp schema gửi cho client.
        expect(GoalBreakdownSchema.parse(g)).toEqual(g);
        expect(g.steps.reduce((s, x) => s + x.deltaS, 0)).toBe(g.targetTimeS);
        for (const n of [...g.steps.map((s) => s.deltaS), ...g.levels.map((l) => l.timeS)]) {
          expect(Number.isSafeInteger(n)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it('phần tiến bộ không vượt trần spec §3.4 (V12)', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        fc.pre(supported(a));
        const g = run(toInput(a));
        const conversion = g.steps[0]?.deltaS ?? 0;
        const progress = 0 - (g.steps.find((s) => s.code === 'PROGRESS')?.deltaS ?? 0);
        expect(progress).toBeGreaterThanOrEqual(0);
        expect(progress).toBeLessThanOrEqual(conversion * GOAL_RULES.crazyProgressCap);
        if (a.mode === 'standard' || a.daysToRace > GOAL_RULES.crazyMaxDaysForCap) {
          expect(progress).toBe(0);
        }
      }),
      RUNS,
    );
  });

  it('mốc chậm hơn thì mục tiêu không nhanh hơn', () => {
    fc.assert(
      fc.property(arbInput, fc.integer({ min: 1, max: 120 }), (a, slowerBy) => {
        fc.pre(supported(a));
        const base = toInput(a);
        const slower = toInput(a, base.benchmark.timeS + slowerBy);
        expect(run(slower).targetTimeS).toBeGreaterThanOrEqual(run(base).targetTimeS);
      }),
      RUNS,
    );
  });

  it('km tuần nhiều hơn thì mục tiêu không chậm hơn; chạy dài không đổi thời gian', () => {
    fc.assert(
      fc.property(arbInput, fc.integer({ min: 1, max: 40 }), (a, more) => {
        fc.pre(supported(a));
        const base = run(toInput(a)).targetTimeS;
        expect(run(toInput({ ...a, weeklyKm: a.weeklyKm + more })).targetTimeS).toBeLessThanOrEqual(
          base,
        );
        expect(run(toInput({ ...a, longestKm: 42 - a.longestKm })).targetTimeS).toBe(base);
      }),
      RUNS,
    );
  });

  it('ở 10°C không cộng nhiệt, ở 40°C dùng mức cộng của 35°C', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        fc.pre(supported(a));
        const cool = run(toInput({ ...a, forecast: 10 }));
        const hot = run(toInput({ ...a, forecast: 40 }));
        const unavailable = run(toInput({ ...a, forecast: undefined }));
        const ceiling = run(toInput({ ...a, forecast: 35 }));
        expect(cool.targetTimeS).toBe(unavailable.targetTimeS);
        expect(hot.targetTimeS).toBe(ceiling.targetTimeS);
        expect(hot.targetTimeS).toBeGreaterThanOrEqual(cool.targetTimeS);
      }),
      RUNS,
    );
  });

  it('nóng hơn không làm mục tiêu nhanh hơn trên toàn miền đầu vào', () => {
    const temperature = fc.double({ min: -60, max: 60, noNaN: true });
    fc.assert(
      fc.property(arbInput, temperature, temperature, (a, first, second) => {
        fc.pre(supported(a));
        const cool = run(toInput({ ...a, forecast: Math.min(first, second) }));
        const hot = run(toInput({ ...a, forecast: Math.max(first, second) }));
        expect(hot.targetTimeS).toBeGreaterThanOrEqual(cool.targetTimeS);
      }),
      RUNS,
    );
  });
});
