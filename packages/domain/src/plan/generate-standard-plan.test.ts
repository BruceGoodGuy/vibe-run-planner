import {
  LocalDateSchema,
  PlanPreparationSnapshotSchema,
  RequiredDataCodeSchema,
} from '@run-planner/contracts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { addDays, daysBetween } from '../local-date';
import { generateStandardPlan } from './generate-standard-plan';
import { STANDARD_PLAN_RULES } from './plan-calendar';
import { validatePlan } from '../validate/validate-plan';

const today = LocalDateSchema.parse('2026-12-14');
const weekdays = [1, 2, 3, 4, 5, 6, 7];
const benchmark = {
  date: '2026-12-12',
  distanceM: 5000,
  timeS: 1265,
  rpe: 9,
  elevationGainM: 10,
  gpsStable: true,
  sleepHoursNightBefore: 7,
  legGymWithin48h: false,
};
const availability = [1, 2, 3, 4, 5, 7].map((weekday) => ({ weekday, maxMinutes: 120 }));
const input = (distanceM = 10000, days = 70, overrides = {}) =>
  PlanPreparationSnapshotSchema.parse({
    today,
    race: { distanceM, date: addDays(today, days) },
    benchmark,
    weeklyKm: Array.from({ length: 12 }, () => 45),
    longestRunKm: 16,
    availability,
    longRunWeekday: 7,
    legGymWeekdays: [],
    upperGymWeekdays: [],
    heartRate: { measuredHrMax: 190 },
    parQPositive: false,
    ...overrides,
  });

function generated(snapshot = input()) {
  const plan = generateStandardPlan(snapshot);
  if (!plan.ok) throw new Error(JSON.stringify(plan.error));
  return plan.value;
}

describe('sinh plan thường', () => {
  it.each([5000, 10000, HALF_MARATHON_M, MARATHON_M])(
    'mỗi giai đoạn trước taper của cự ly %s đủ 7 ngày với mọi ngày bắt đầu',
    (distance) => {
      const days = distance === MARATHON_M ? 84 : distance === HALF_MARATHON_M ? 56 : 42;
      for (const offset of weekdays.map((day) => day - 1)) {
        const start = addDays(today, offset);
        const plan = generated(
          input(distance, days, {
            today: start,
            race: { date: addDays(start, days), distanceM: distance },
          }),
        );
        const periods = plan.weeks.flatMap((week) => week.periods);
        let cursor = start;
        for (const period of periods) {
          expect(period.startDate).toBe(cursor);
          cursor = addDays(period.endDate, 1);
        }
        expect(cursor).toBe(plan.race.date);
        for (const phase of ['base', 'build', 'peak'] as const) {
          const phaseDays = periods
            .filter((period) => period.phase === phase)
            .reduce((sum, { startDate, endDate }) => sum + daysBetween(startDate, endDate) + 1, 0);
          expect(phaseDays, `${phase}, bắt đầu ${start}`).toBeGreaterThanOrEqual(7);
        }
      }
    },
  );

  it.each([
    [HALF_MARATHON_M, 'HM'],
    [MARATHON_M, 'M'],
  ] as const)('xếp đoạn pace cao điểm của cự ly %s bên trong buổi chạy dài', (distance, zone) => {
    const plan = generated(input(distance, 98));
    const peak = plan.weeks.filter(({ periods }) => periods[0]?.phase === 'peak');
    const racePace = peak
      .flatMap(({ workouts }) => workouts)
      .filter(({ segments }) => segments.some((segment) => segment.zone === zone));
    expect(racePace.length).toBeGreaterThan(0);
    for (const workout of racePace) {
      expect(workout).toMatchObject({
        hard: true,
        purpose: 'long_endurance',
        trace: { purpose: 'long_endurance', secondary_purpose: 'race_specific' },
      });
      expect(workout.segments[0]?.zone).toBe('E');
      expect(workout.segments.at(-1)?.zone).toBe('E');
    }
    for (const week of peak) {
      expect(week.workouts.filter(({ hard }) => hard).length).toBeLessThanOrEqual(2);
    }
  });

  it.each([
    [HALF_MARATHON_M, 'HM'],
    [MARATHON_M, 'M'],
  ] as const)(
    'giữ vùng T và %s khi giảm km taper và còn slot chạy dài phù hợp',
    (distance, zone) => {
      const taperWorkouts = (longRunWeekday: number) =>
        generated(input(distance, 98, { longRunWeekday }))
          .weeks.flatMap(({ workouts }) => workouts)
          .filter(({ phase }) => phase === 'taper');
      const taper = taperWorkouts(4);
      const racePace = taper.filter(({ segments }) =>
        segments.some((segment) => segment.zone === zone),
      );
      expect(racePace.length).toBeGreaterThan(0);
      for (const workout of racePace) {
        expect(workout).toMatchObject({
          hard: true,
          purpose: 'long_endurance',
          trace: { purpose: 'long_endurance', secondary_purpose: 'race_specific' },
        });
        expect(daysBetween(workout.date, addDays(today, 98))).toBeGreaterThanOrEqual(2);
      }
      expect(taper.some(({ segments }) => segments.some((segment) => segment.zone === 'T'))).toBe(
        true,
      );
      expect(
        taper.flatMap(({ segments }) => segments).some((segment) => segment.zone === 'I'),
      ).toBe(false);

      const eve = taperWorkouts(7).at(-1);
      expect(eve?.date).toBe(addDays(today, 97));
      expect(eve?.segments.map((segment) => segment.zone)).toEqual(['E']);
      expect(eve?.trace.adjustments).toContain('HEAVY_SPACING');
      expect(eve?.trace.secondary_purpose).toBeUndefined();
    },
  );

  it('dùng Friel Z1–Z2 cho E, Z3 cho M và Z4 cho T khi có LTHR', () => {
    const plan = generated(input(MARATHON_M, 98, { heartRate: { lthr: 170 } }));
    const ranges = plan.weeks.flatMap(({ workouts }) =>
      workouts.flatMap(({ trace }) => trace.hr_source?.ranges ?? []),
    );
    for (const [zone, name, minBpm, maxBpm] of [
      ['E', 'Z1–Z2', null, 152],
      ['M', 'Z3', 153, 161],
      ['T', 'Z4', 162, 169],
    ] as const) {
      expect(ranges.find((range) => range.zone === zone)).toMatchObject({
        evidence: 'app_rule',
        hr: { name, minBpm, maxBpm },
      });
    }
    const easyOnly = generated(
      input(10000, 70, {
        heartRate: { lthr: 170 },
        benchmark: null,
        parQPositive: true,
      }),
    );
    expect(easyOnly.weeks[0]?.workouts[0]?.segments[0]?.target).toMatchObject({
      method: 'heart_rate',
      zone: { name: 'Z1–Z2', minBpm: null, maxBpm: 152 },
    });
  });

  it('giới hạn E chưa có pace theo chạy dài và 60 phút, tính ngân sách test trên thời lượng thật', () => {
    const plan = generated(
      input(10000, 84, {
        benchmark: null,
        availability: availability.map(({ weekday }) => ({
          weekday,
          maxMinutes: weekday === 7 ? 40 : 150,
        })),
      }),
    );
    for (const week of plan.weeks) {
      const long = week.workouts.find(({ purpose }) => purpose === 'long_endurance');
      const durationS = week.workouts.reduce((sum, workout) => sum + workout.durationS, 0);
      for (const workout of week.workouts) {
        const test = workout.segments.find(({ zone }) => zone === 'test');
        if (test) {
          expect(test.durationS * 4).toBeLessThanOrEqual(durationS);
          expect(test.durationS * 2).toBeLessThanOrEqual(workout.durationS);
          expect(workout.trace.unpaced_easy_limit).toBeUndefined();
        } else if (workout !== long) {
          expect(workout.durationS).toBeLessThanOrEqual(Math.min(3600, long?.durationS ?? 3600));
        } else {
          expect(workout.trace.unpaced_easy_limit).toBeUndefined();
        }
      }
    }
    expect(
      plan.weeks[0]?.workouts.find(({ purpose }) => purpose === 'aerobic_endurance')?.trace
        .unpaced_easy_limit,
    ).toEqual({ maxDurationS: 40 * 60, evidence: 'app_rule' });
    const fullLengthLong = generated(input(10000, 84, { benchmark: null }));
    expect(
      fullLengthLong.weeks[0]?.workouts.find(({ purpose }) => purpose === 'long_endurance')
        ?.durationS,
    ).toBe(90 * 60);
    expect(
      fullLengthLong.weeks[0]?.workouts.find(({ purpose }) => purpose === 'aerobic_endurance'),
    ).toMatchObject({
      durationS: 3600,
      trace: { unpaced_easy_limit: { maxDurationS: 3600, evidence: 'app_rule' } },
    });
    expect(generated().weeks[0]?.workouts[0]?.trace.unpaced_easy_limit).toBeUndefined();
  });

  it('ghi V04 trên tuần và V09 trên mọi buổi taper', () => {
    for (const week of generated().weeks) {
      expect(week.trace.rules).toContain('V04');
      for (const workout of week.workouts) {
        expect(workout.trace.rules.includes('V09')).toBe(workout.phase === 'taper');
      }
    }
  });

  it('chọn slot test đầu tiên khả thi sau khi giới hạn thời lượng E', () => {
    const plan = generated(
      input(10000, 84, {
        benchmark: null,
        availability: [
          { weekday: 1, maxMinutes: 30 },
          { weekday: 2, maxMinutes: 150 },
          { weekday: 7, maxMinutes: 5 },
        ],
      }),
    );
    expect(plan.weeks[0]?.workouts.find(({ purpose }) => purpose === 'benchmark_test')?.date).toBe(
      addDays(today, 1),
    );
  });

  it.each([
    [5000, 42, 7, [0.5]],
    [10000, 42, 7, [0.5]],
    [HALF_MARATHON_M, 56, 10, [0.6, 0.4]],
    [MARATHON_M, 84, 14, [0.6, 0.4]],
  ] as const)(
    'taper theo ngày đua %s và yêu cầu đủ thời gian',
    (distance, days, taper, fractions) => {
      const snapshot = input(distance, days);
      const plan = generated(snapshot);
      expect(plan.race.date).toBe(snapshot.race.date);
      expect(daysBetween(plan.taper.startDate, plan.race.date)).toBe(taper);
      expect(plan.taper.stages.map(({ volumeFraction }) => volumeFraction)).toEqual(fractions);
      expect(
        new Set(plan.weeks.flatMap(({ periods }) => periods.map(({ phase }) => phase))),
      ).toEqual(new Set(['base', 'build', 'peak', 'taper']));
      expect(generateStandardPlan(input(distance, days - 1))).toMatchObject({
        ok: false,
        error: { code: 'STANDARD_PLAN_TOO_SHORT', minimumWeeks: days / 7, suggestion: 'crazy' },
      });
    },
  );

  it('tính mốc 4 tuần, phân giai đoạn và tuần hồi phục theo chu kỳ', () => {
    const plan = generated(
      input(10000, 84, { weeklyKm: [80, 80, 80, 80, 80, 80, 80, 80, 42, 44, 46, 48] }),
    );
    expect(plan.avgWeeklyKm).toBe(45);
    expect(plan.weeks.slice(0, 4).map((week) => week.periods[0]?.phase)).toEqual(
      Array(4).fill('base'),
    );
    expect(plan.weeks[0]?.fullWeekTargetM).toBe(45000);
    const prior = plan.weeks[2]!;
    const recovery = plan.weeks[3]!;
    expect(recovery.recovery).toBe(true);
    expect(recovery.fullWeekTargetM).toBe(Math.floor(prior.fullWeekTargetM * 0.75));
    // T76: giữ mức trong bậc, chỉ tăng ở đầu chu kỳ sau tuần hồi phục.
    expect(plan.weeks[1]?.fullWeekTargetM).toBe(45000);
    expect(prior.fullWeekTargetM).toBe(45000);
    const lastNormalM = Math.floor(prior.fullWeekDistanceM);
    expect(plan.weeks[4]?.fullWeekTargetM).toBe(
      Math.min(Math.floor(lastNormalM * 1.1), Math.floor(45000 * 1.4)),
    );
    expect(plan.weeks.slice(-3).every((week) => !week.recovery)).toBe(true);
    expect(plan.goal?.steps.at(-1)).toMatchObject({
      code: 'PROGRESS',
      inputs: { capFraction: 0.02 },
    });
  });

  it('tính tuần chất lượng khi T và chạy dài nặng đã dùng hết hai chỗ', () => {
    // T76: chạy dài của 5K/10K tối đa 90 phút nên không còn nặng; dùng HM.
    const plan = generated(input(HALF_MARATHON_M, 84, { weeklyKm: Array(12).fill(65) }));
    const build = plan.weeks.find(
      ({ periods, recovery, workouts }) =>
        periods[0]?.phase === 'build' &&
        !recovery &&
        workouts.some(({ purpose, hard }) => purpose === 'long_endurance' && hard),
    );
    expect(build?.qualityWeek).toBe(true);
    expect(
      build?.workouts
        .filter(({ hard }) => hard)
        .map(({ purpose }) => purpose)
        .sort(),
    ).toEqual(['lactate_threshold', 'long_endurance']);
  });

  it('xếp buổi test 3K đầu tuần và chờ kết quả để tính pace/mục tiêu', () => {
    const plan = generated(input(10000, 70, { benchmark: null, weeklyKm: Array(12).fill(19) }));
    expect(plan.status).toBe('benchmark_pending');
    expect(plan.goal).toBeNull();
    const first = plan.weeks[0]?.workouts[0];
    expect(first).toMatchObject({ date: today, purpose: 'benchmark_test', hard: true });
    expect(first?.segments.find(({ zone }) => zone === 'test')?.distanceM).toBe(3000);
    expect(
      plan.weeks
        .flatMap(({ workouts }) => workouts)
        .every(({ trace }) => trace.pace_source === null),
    ).toBe(true);
  });

  it('lịch test 5K thay mốc hết hạn tuân thủ giới hạn gym chân và thời gian E', () => {
    const stale = { ...benchmark, date: '2026-10-01' };
    const snapshot = input(10000, 70, { benchmark: stale });
    const plan = generated(snapshot);
    const firstWeek = plan.weeks[0]!;
    const test = firstWeek.workouts[0]!;
    const segments = firstWeek.workouts.flatMap((session) => session.segments);
    const easyS = segments
      .filter(({ zone }) => zone === 'E')
      .reduce((total, segment) => total + segment.durationS, 0);
    expect(test.segments.find(({ zone }) => zone === 'test')?.distanceM).toBe(5000);
    expect(easyS * 4).toBeGreaterThanOrEqual(
      segments.reduce((total, segment) => total + segment.durationS, 0) * 3,
    );
    const moved = generated({ ...snapshot, legGymWeekdays: [7] });
    expect(moved.weeks[0]?.workouts.find(({ purpose }) => purpose === 'benchmark_test')?.date).toBe(
      addDays(today, 1),
    );
    expect(generateStandardPlan({ ...snapshot, legGymWeekdays: [1, 2, 3, 4, 5, 6, 7] })).toEqual({
      ok: false,
      error: { code: 'BENCHMARK_TEST_UNSCHEDULABLE', date: today },
    });
    expect(
      generateStandardPlan({
        ...snapshot,
        availability: availability.map(({ weekday }) => ({ weekday, maxMinutes: 1 })),
      }),
    ).toMatchObject({ ok: false, error: { code: 'BENCHMARK_TEST_UNSCHEDULABLE' } });
  });

  it('mốc test 3K dùng được cho pace marathon khi chưa đủ mốc tính mục tiêu', () => {
    const snapshot = input(MARATHON_M, 84, { benchmark: null, weeklyKm: Array(12).fill(19) });
    expect(generated(snapshot).status).toBe('benchmark_pending');
    const plan = generated({
      ...snapshot,
      benchmark: { ...benchmark, date: today, distanceM: 3000, timeS: 900 },
    });
    expect(plan).toMatchObject({
      status: 'standard',
      goal: null,
      goalUnavailableReason: 'MARATHON_BENCHMARK_DISTANCE',
    });
    expect(plan.weeks[0]?.workouts[0]?.trace.pace_source?.benchmark.distanceM).toBe(3000);
  });

  it('trả lý do khi lịch HM chỉ có slot ở bậc taper giảm 40%', () => {
    expect(
      generateStandardPlan(
        input(HALF_MARATHON_M, 56, {
          availability: [{ weekday: 1, maxMinutes: 240 }],
        }),
      ),
    ).toMatchObject({ ok: false, error: { code: 'TAPER_VOLUME_UNSCHEDULABLE' } });
  });

  it('phân bổ lại km cùng bậc taper khi slot ngắn rơi ở tuần trước', () => {
    const plan = generated(
      input(10000, 70, {
        today: '2026-12-20',
        race: { distanceM: 10000, date: '2027-02-28' },
        weeklyKm: Array(12).fill(40),
        availability: Array.from({ length: 7 }, (_, i) => ({
          weekday: i + 1,
          maxMinutes: i === 6 ? 10 : 120,
        })),
      }),
    );
    const taper = plan.weeks
      .flatMap(({ workouts }) => workouts)
      .filter(({ phase }) => phase === 'taper');
    expect(taper).toHaveLength(7);
    expect(taper[0]?.durationS).toBeLessThanOrEqual(600);
    expect(taper.reduce((sum, workout) => sum + workout.distanceM, 0)).toBe(
      Math.floor(plan.taper.referenceWeekM * 0.5),
    );
  });

  it('giảm km phần thường nếu buổi chạy dài mở đầu taper dồn tải vào tuần trộn', () => {
    const plan = generated(
      input(MARATHON_M, 90, {
        weeklyKm: Array(12).fill(24),
        availability: weekdays.map((weekday) => ({ weekday, maxMinutes: 180 })),
      }),
    );
    const mixedIndex = plan.weeks.findIndex(({ periods }) =>
      periods.some(({ phase }) => phase === 'taper'),
    );
    const mixed = plan.weeks[mixedIndex]!;
    const [older, previous, last] = plan.weeks.slice(mixedIndex - 3, mixedIndex);
    expect(mixed.workouts.at(-1)).toMatchObject({ phase: 'taper', purpose: 'long_endurance' });
    expect(mixed.fullWeekDistanceM).toBeLessThanOrEqual(mixed.fullWeekTargetM);
    expect(
      (mixed.fullWeekDistanceM + last!.fullWeekDistanceM) /
        (older!.fullWeekDistanceM + previous!.fullWeekDistanceM),
    ).toBeLessThan(1.3);
  });

  it('không đặt tuần hồi phục chồng lên 14 ngày trước khi taper bắt đầu giữa tuần', () => {
    const plan = generated(
      input(10000, 42, {
        today: '2026-12-17',
        race: { distanceM: 10000, date: '2027-01-28' },
      }),
    );
    expect(plan.weeks.some(({ recovery }) => recovery)).toBe(false);
  });

  it('giữ slot chạy dài duy nhất trước taper trong tuần trộn dưới dạng E', () => {
    const plan = generated(
      input(10000, 71, {
        longRunWeekday: 1,
        availability: [1, 4, 6].map((weekday) => ({ weekday, maxMinutes: 120 })),
      }),
    );
    const beforeTaper = addDays(plan.taper.startDate, -1);
    const session = plan.weeks
      .flatMap(({ workouts }) => workouts)
      .find(({ date }) => date === beforeTaper);
    expect(session).toMatchObject({
      purpose: 'aerobic_endurance',
      hard: false,
      trace: { adjustments: ['LONG_RUN_VOLUME_LIMIT'] },
    });
  });

  it('taper giữa tuần giữ hai bậc khối lượng và chạy dài theo ngày đã chọn', () => {
    const plan = generated(input(HALF_MARATHON_M, 59, { weeklyKm: Array(12).fill(65) }));
    expect(plan.taper.startDate).toBe(addDays(today, 49));
    for (const stage of plan.taper.stages) {
      const workouts = plan.weeks
        .flatMap((week) => week.workouts)
        .filter(({ date }) => date >= stage.startDate && date <= stage.endDate);
      expect(workouts.length).toBeGreaterThan(0);
      const totalM = workouts.reduce((sum, workout) => sum + workout.distanceM, 0);
      expect(totalM).toBeCloseTo(
        (plan.taper.referenceWeekM * stage.volumeFraction * workouts.length) / availability.length,
        -1,
      );
    }
    for (const week of plan.weeks) {
      const long = week.workouts.find(({ purpose }) => purpose === 'long_endurance');
      if (!long) continue;
      expect(new Date(long.date + 'T00:00:00Z').getUTCDay()).toBe(0);
      expect(long.durationS).toBeLessThanOrEqual(150 * 60);
      if (long.phase !== 'taper') expect(long.distanceM).toBeLessThanOrEqual(week.distanceM * 0.3);
    }
  });

  it('PAR-Q+ có thể tập nhẹ theo RPE khi mốc và nhịp tim đều thiếu', () => {
    const plan = generated(
      input(10000, 42, { benchmark: null, heartRate: {}, parQPositive: true }),
    );
    expect(plan).toMatchObject({ status: 'easy_only', advisory: 'CONSULT_DOCTOR', goal: null });
    const workouts = plan.weeks.flatMap((week) => week.workouts);
    expect(workouts.length).toBeGreaterThan(0);
    for (const workout of workouts) {
      expect(workout.hard).toBe(false);
      expect(workout.segments).toEqual([
        expect.objectContaining({ zone: 'E', target: { method: 'rpe', min: 2, max: 3 } }),
      ]);
    }
  });

  it('đổi bài nặng thành E nếu các ngày gym chắn lịch và hiện ghi chú tuần đua', () => {
    const plan = generated(input(10000, 77, { legGymWeekdays: [1, 2, 3, 4, 5, 6, 7] }));
    const build = plan.weeks.find(({ periods }) => periods[0]?.phase === 'build');
    expect(build?.workouts.some(({ trace }) => trace.adjustments.includes('LEG_GYM'))).toBe(true);
    expect(build?.workouts.every(({ hard }) => !hard)).toBe(true);
    expect(plan.race.notes).toContain('STOP_HEAVY_LEG_GYM');
  });

  it.each([
    ['fresh', false, true],
    ['fresh', false, false],
    ['missing', false, false],
    ['stale', false, false],
    ['fresh', true, false],
    ['missing', true, false],
    ['stale', true, false],
  ] as const)(
    'plan tất định và giữ giới hạn khi mốc %s, PAR-Q+ dương %s, lịch thưa %s',
    (state, parQPositive, sparse) => {
      let successfulPlans = 0;
      fc.assert(
        fc.property(
          fc
            .constantFrom(5000, 10000, HALF_MARATHON_M, MARATHON_M)
            .chain((distance) =>
              fc
                .integer({ min: STANDARD_PLAN_RULES.distance[distance].minimumWeeks * 7, max: 130 })
                .map((days) => ({ distance, days })),
            ),
          sparse
            ? fc.integer({ min: 24, max: 70 }).map((km) => Array<number>(12).fill(km))
            : fc.array(fc.integer({ min: 17, max: 65 }), { minLength: 12, maxLength: 12 }),
          fc.uniqueArray(
            fc.record({
              weekday: fc.integer({ min: 1, max: 7 }),
              maxMinutes: sparse ? fc.constant(180) : fc.integer({ min: 75, max: 210 }),
            }),
            { minLength: sparse ? 3 : 6, maxLength: 7, selector: ({ weekday }) => weekday },
          ),
          fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: sparse ? 0 : 2 }),
          fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: sparse ? 0 : 4 }),
          ({ distance, days }, weeklyKm, slots, legGymWeekdays, upperGymWeekdays) => {
            const snapshot = input(distance, days, {
              weeklyKm,
              availability: slots,
              legGymWeekdays,
              upperGymWeekdays,
              parQPositive,
              benchmark:
                state === 'fresh'
                  ? benchmark
                  : state === 'stale'
                    ? { ...benchmark, date: addDays(today, -43) }
                    : null,
            });
            const result = generateStandardPlan(snapshot);
            expect(JSON.stringify(result)).toBe(
              JSON.stringify(
                generateStandardPlan({
                  ...snapshot,
                  availability: [...snapshot.availability].reverse(),
                  legGymWeekdays: [...legGymWeekdays].reverse(),
                  upperGymWeekdays: [...upperGymWeekdays].reverse(),
                }),
              ),
            );
            if (!result.ok) {
              expect(sparse).toBe(false);
              expect(['BENCHMARK_TEST_UNSCHEDULABLE', 'TAPER_VOLUME_UNSCHEDULABLE']).toContain(
                result.error.code,
              );
              return;
            }
            successfulPlans += 1;
            const plan = result.value;
            expect(plan.status).toBe(
              parQPositive ? 'easy_only' : state === 'fresh' ? 'standard' : 'benchmark_pending',
            );
            let lastHard: typeof today | null = null;
            let nextStart = today;
            const baselineM = (weeklyKm.slice(-4).reduce((total, km) => total + km, 0) * 1000) / 4;
            const effective = [baselineM, baselineM, baselineM];
            let lastNormalM = baselineM;
            let taperMeters = 0;
            const legDates = plan.weeks.flatMap(({ gym }) =>
              gym.filter(({ kind }) => kind === 'legs').map(({ date }) => date),
            );
            for (const week of plan.weeks) {
              expect(week.startDate).toBe(nextStart);
              nextStart = addDays(week.endDate, 1);
              const sum = week.workouts.reduce((total, workout) => total + workout.distanceM, 0);
              const durationS = week.workouts.reduce(
                (total, workout) => total + workout.durationS,
                0,
              );
              const easyS = week.workouts
                .flatMap(({ segments }) => segments)
                .filter(({ zone }) => zone === 'E')
                .reduce((total, segment) => total + segment.durationS, 0);
              expect(easyS * 4).toBeGreaterThanOrEqual(durationS * 3);
              expect(week.workouts.filter(({ hard }) => hard).length).toBeLessThanOrEqual(2);
              const [older, previous, last] = effective.slice(-3) as [number, number, number];
              if (older + previous > 0)
                expect((week.fullWeekDistanceM + last) / (older + previous)).toBeLessThan(1.3);
              effective.push(week.fullWeekDistanceM);
              if (!week.periods.some(({ phase }) => phase === 'taper')) {
                if (parQPositive) {
                  expect(week.recovery).toBe(false);
                  expect(week.fullWeekTargetM).toBe(baselineM);
                } else if (!week.recovery) {
                  expect(week.fullWeekTargetM).toBeLessThanOrEqual(lastNormalM * 1.1 + 1e-9);
                  lastNormalM = week.fullWeekDistanceM;
                }
              }
              for (const workout of week.workouts) {
                const weekday = new Date(workout.date + 'T00:00:00Z').getUTCDay() || 7;
                const slot = slots.find((slot) => slot.weekday === weekday);
                expect(slot).toBeDefined();
                expect(workout.durationS).toBeLessThanOrEqual(slot!.maxMinutes * 60);
                expect(workout.trace.purpose).toBe(workout.purpose);
                if (workout.phase === 'taper') taperMeters += workout.distanceM;
                if (workout.purpose === 'long_endurance') {
                  // T76: chạy dài dài hơn mọi buổi ngoài taper của tuần (trừ buổi test). Trong taper,
                  // các bậc giảm dần nên buổi E của bậc trước có thể dài hơn chạy dài của bậc sau.
                  for (const other of week.workouts) {
                    if (other.segments.some(({ zone }) => zone === 'test')) continue;
                    if (other.phase === 'taper') continue;
                    expect(other.distanceM).toBeLessThanOrEqual(workout.distanceM);
                  }
                  if (distance >= HALF_MARATHON_M) {
                    expect(workout.durationS).toBeLessThanOrEqual(
                      (distance === MARATHON_M ? 180 : 150) * 60,
                    );
                  }
                }
                for (const [zone, fraction] of [
                  ['T', 0.1],
                  ['I', 0.08],
                ] as const) {
                  const work = workout.segments
                    .filter((segment) => segment.zone === zone)
                    .reduce((total, segment) => total + (segment.distanceM ?? 0), 0);
                  expect(work).toBeLessThanOrEqual(sum * fraction + 1e-9);
                }
                if (!workout.hard) continue;
                expect(parQPositive).toBe(false);
                if (lastHard) expect(daysBetween(lastHard, workout.date)).toBeGreaterThanOrEqual(2);
                expect(
                  legDates.some(
                    (date) => date <= workout.date && daysBetween(date, workout.date) < 2,
                  ),
                ).toBe(false);
                if (workout.trace.placement.previousLegGymHours !== null)
                  expect(workout.trace.placement.previousLegGymHours).toBeGreaterThanOrEqual(48);
                lastHard = workout.date;
              }
            }
            expect(nextStart).toBe(plan.race.date);
            const taperDays = daysBetween(plan.taper.startDate, plan.race.date);
            const taperSlots = Array.from({ length: taperDays }, (_, offset) => {
              const date = addDays(plan.taper.startDate, offset);
              return new Date(date + 'T00:00:00Z').getUTCDay() || 7;
            }).filter((weekday) => slots.some((slot) => slot.weekday === weekday));
            const referenceM = (plan.taper.referenceWeekM * taperSlots.length) / slots.length;
            expect(taperMeters).toBeLessThanOrEqual(referenceM * 0.59);
            expect(taperMeters).toBeGreaterThanOrEqual(referenceM * 0.4);
          },
        ),
        { numRuns: sparse ? 100 : 50 },
      );
      expect(successfulPlans).toBeGreaterThan(0);
    },
  );
});

describe('chế độ Cơ bản (T59)', () => {
  const basic = (overrides = {}) =>
    input(HALF_MARATHON_M, 70, {
      heartRate: {},
      planMode: 'basic',
      paceBasis: 'self_reported_result',
      ...overrides,
    });
  const tests = (plan: ReturnType<typeof generated>) =>
    plan.weeks.flatMap((week, index) =>
      week.workouts.filter(({ purpose }) => purpose === 'benchmark_test').map(() => index),
    );

  it('mốc tự khai cho pace không cần vùng tim, vẫn xếp test xác nhận ở tuần 2', () => {
    const advanced = generateStandardPlan(input(HALF_MARATHON_M, 70, { heartRate: {} }));
    expect(advanced).toEqual({ ok: false, error: { code: 'MISSING_HR_REFERENCE' } });
    const plan = generated(basic());
    const json = JSON.stringify(plan);
    expect(json).toContain('"hr_source":null');
    expect(json).not.toContain('"referenceBpm"');
    expect(json).toContain('"basis":"self_reported_result"');
    expect(tests(plan)).toEqual([1]);
  });

  it.each([
    [[3, 7], 14],
    [[2, 4, 7], 20],
  ])(
    'chưa có pace, lịch %j ngày, %d km/tuần: không buổi E nào dài hơn chạy dài, giữ km tuần (T75)',
    (weekdaysAvailable, km) => {
      const plan = generated(
        input(10000, 84, {
          benchmark: null,
          weeklyKm: Array.from({ length: 12 }, () => km),
          longestRunKm: 8,
          availability: weekdaysAvailable.map((weekday) => ({ weekday, maxMinutes: 120 })),
        }),
      );
      for (const week of plan.weeks) {
        const long = week.workouts.find(({ purpose }) => purpose === 'long_endurance');
        if (!long) continue;
        for (const workout of week.workouts) {
          if (workout.segments.some(({ zone }) => zone === 'test')) continue;
          expect(workout.distanceM).toBeLessThanOrEqual(long.distanceM);
        }
      }
      // Tuần thường đầu tiên không có test giữ km tuần (tuần test bị trần 110% buổi dài nhất, T76).
      const first = plan.weeks.find(
        ({ recovery, workouts }) =>
          !recovery &&
          workouts.every(({ segments }) => segments.every(({ zone }) => zone !== 'test')),
      );
      expect(first?.workouts.reduce((sum, { distanceM }) => sum + distanceM, 0)).toBeGreaterThan(
        km * 1000 * 0.9 * ((first?.workouts.length ?? 0) / weekdaysAvailable.length),
      );
    },
  );

  it('chưa có mốc thì tuần 1 chỉ chạy nhẹ, test ở tuần 2', () => {
    const plan = generated(basic({ benchmark: null, paceBasis: undefined }));
    expect(tests(plan)).toEqual([1]);
    expect(plan.weeks[0]?.workouts.every(({ purpose }) => purpose !== 'benchmark_test')).toBe(true);
  });

  it.each([5000, 10000, HALF_MARATHON_M, MARATHON_M])(
    'plan Cơ bản cự ly %s qua V01–V15, có hoặc chưa có mốc',
    (distanceM) => {
      const ready = {
        requiredData: RequiredDataCodeSchema.options.map((code) => ({
          code,
          status: 'ok' as const,
        })),
      };
      for (const weeklyKm of [15, 25, 40]) {
        for (const overrides of [{}, { benchmark: null, paceBasis: undefined }]) {
          const snapshot = basic({
            race: { distanceM, date: addDays(today, 112) },
            weeklyKm: Array.from({ length: 12 }, () => weeklyKm),
            ...overrides,
          });
          const plan = generated(snapshot);
          const check = validatePlan({ kind: 'standard', plan, snapshot }, ready);
          expect(check.results.filter(({ status }) => status === 'fail')).toEqual([]);
          expect(tests(plan)).toEqual([1]);
        }
      }
    },
  );

  it('tuần test không có bài chất lượng; chạy dài không quá ngưỡng bài nặng', () => {
    const plan = generated(basic({ race: { distanceM: 10000, date: addDays(today, 70) } }));
    const week = plan.weeks[1]!;
    const json = JSON.stringify(week.workouts);
    for (const zone of ['"T"', '"I"', '"R"', '"M"', '"HM"'])
      expect(json).not.toContain(`"zone":${zone}`);
    for (const workout of week.workouts.filter(({ purpose }) => purpose !== 'benchmark_test'))
      expect(workout.durationS).toBeLessThanOrEqual(STANDARD_PLAN_RULES.heavyLongMinutes * 60);
  });

  it('chế độ Nâng cao giữ test ở tuần 1', () => {
    expect(tests(generated(input(HALF_MARATHON_M, 70, { benchmark: null })))).toEqual([0]);
  });
});

describe('kiểm định khoa học T76', () => {
  const zonesOf = (week: { workouts: readonly { segments: readonly { zone: string }[] }[] }) =>
    new Set(week.workouts.flatMap(({ segments }) => segments.map(({ zone }) => zone)));

  it.each([
    ['10K có pace', input(10000, 84, { weeklyKm: Array(12).fill(14), longestRunKm: 8 })],
    [
      '10K chưa có pace, 2 buổi',
      input(10000, 84, {
        benchmark: null,
        weeklyKm: Array(12).fill(14),
        longestRunKm: 8,
        availability: [3, 7].map((weekday) => ({ weekday, maxMinutes: 120 })),
      }),
    ],
    ['marathon', input(MARATHON_M, 112, { weeklyKm: Array(12).fill(50), longestRunKm: 26 })],
  ])('%s: không buổi nào dài hơn 110%% buổi dài nhất đã có (Frandsen 2025)', (_, snapshot) => {
    const plan = generated(snapshot);
    let longestM = Math.max(
      snapshot.longestRunKm * 1000,
      (snapshot.weeklyKm.slice(-4).reduce((sum, km) => sum + km, 0) * 1000) /
        4 /
        snapshot.availability.length,
    );
    for (const week of plan.weeks) {
      const capM = Math.floor((longestM * STANDARD_PLAN_RULES.sessionGrowthPercent) / 100);
      for (const { distanceM, segments } of week.workouts) {
        if (segments.some(({ zone }) => zone === 'test')) continue;
        expect(distanceM).toBeLessThanOrEqual(capM);
      }
      longestM = Math.max(longestM, ...week.workouts.map(({ distanceM }) => distanceM));
    }
  });

  it('10K: chạy dài không quá 90 phút, có bài I trước taper, taper chỉ dùng vùng đã tập', () => {
    const plan = generated(input(10000, 70, { weeklyKm: Array(12).fill(40) }));
    const normal = plan.weeks.filter(
      ({ recovery, periods }) => !recovery && periods.every(({ phase }) => phase !== 'taper'),
    );
    for (const week of plan.weeks)
      for (const workout of week.workouts)
        if (workout.purpose === 'long_endurance')
          expect(workout.durationS).toBeLessThanOrEqual(90 * 60);
    expect(normal.some((week) => zonesOf(week).has('I'))).toBe(true);
    const before = new Set(normal.slice(-2).flatMap((week) => [...zonesOf(week)]));
    for (const week of plan.weeks.filter(({ periods }) =>
      periods.some(({ phase }) => phase === 'taper'),
    ))
      for (const zone of zonesOf(week))
        if (zone === 'T' || zone === 'I') expect(before.has(zone)).toBe(true);
  });

  it('5K ba buổi: Xây dựng và Cao điểm xen kẽ T và I', () => {
    const plan = generated(
      input(5000, 56, {
        weeklyKm: Array(12).fill(15),
        longestRunKm: 6,
        availability: [1, 3, 6].map((weekday) => ({ weekday, maxMinutes: 90 })),
      }),
    );
    const kinds = plan.weeks
      .filter(
        ({ recovery, periods }) =>
          !recovery && periods.every(({ phase }) => phase === 'build' || phase === 'peak'),
      )
      .map((week) => [...zonesOf(week)].filter((zone) => zone === 'T' || zone === 'I').join());
    expect(kinds.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1]);
  });

  it('tăng km theo bậc: giữ mức trong chu kỳ, 10K không vượt 1,4 lần mức nền', () => {
    const plan = generated(input(10000, 112, { weeklyKm: Array(12).fill(40) }));
    const ceilingM = Math.floor((40_000 * STANDARD_PLAN_RULES.shortRacePeakPercent) / 100);
    for (const [index, week] of plan.weeks.entries()) {
      expect(week.fullWeekTargetM).toBeLessThanOrEqual(ceilingM);
      const previous = plan.weeks[index - 1];
      if (!previous || week.recovery || previous.recovery || index % 4 === 0) continue;
      if (week.periods.some(({ phase }) => phase === 'taper')) continue;
      expect(week.fullWeekTargetM).toBeLessThanOrEqual(previous.fullWeekTargetM);
    }
  });

  it('chạy dài marathon chạm buổi dài nhất trước plan ở Cao điểm', () => {
    const plan = generated(
      input(MARATHON_M, 112, {
        weeklyKm: Array(12).fill(50),
        longestRunKm: 26,
        availability: [
          ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, maxMinutes: 90 })),
          { weekday: 7, maxMinutes: 200 },
        ],
      }),
    );
    const peakLong = Math.max(
      ...plan.weeks
        .filter(({ periods }) => periods[0]?.phase === 'peak')
        .flatMap(({ workouts }) =>
          workouts
            .filter(({ purpose }) => purpose === 'long_endurance')
            .map(({ distanceM }) => distanceM),
        ),
    );
    expect(peakLong).toBeGreaterThanOrEqual(24_000);
  });
});
