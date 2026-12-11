import {
  CrazyPlanInputSchema,
  CrazyPlanPreviewSchema,
  CrazyPlanSnapshotSchema,
  LocalDateSchema,
  RequiredDataCodeSchema,
} from '@run-planner/contracts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HALF_MARATHON_M, MARATHON_M } from '../distances';
import { addDays } from '../local-date';
import { validatePlan } from '../validate/validate-plan';
import { generateCrazyPlan } from './generate-crazy-plan';

const today = LocalDateSchema.parse('2026-12-17');
const availability = [2, 3, 4, 6, 7].map((weekday) => ({ weekday, maxMinutes: 120 }));
const benchmark = {
  date: '2026-12-15',
  distanceM: 5000,
  timeS: 1265,
  rpe: 9,
  temperatureC: 24,
  elevationGainM: 10,
  gpsStable: true,
  sleepHoursNightBefore: 7,
  legGymWithin48h: false,
};
const ready = {
  requiredData: RequiredDataCodeSchema.options.map((code) => ({ code, status: 'ok' as const })),
};
function input(days = 24, distanceM = HALF_MARATHON_M, overrides = {}) {
  return CrazyPlanSnapshotSchema.parse({
    today,
    race: { distanceM, date: addDays(today, days) },
    benchmark,
    benchmarkChoice: 'reuse',
    availability,
    longestRunKm: 16,
    weeklyKm: Array<number>(12).fill(38),
    longRunWeekday: 7,
    legGymWeekdays: [],
    upperGymWeekdays: [1],
    heartRate: { measuredHrMax: 190 },
    parQPositive: false,
    ...overrides,
  });
}
function generated(snapshot = input()) {
  const result = generateCrazyPlan(snapshot);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

describe('Crazy mode · T15', () => {
  it('contract bắt buộc có lựa chọn mốc và loại trường ngoài schema', () => {
    const { today: plannedDate, ...request } = input();
    expect(plannedDate).toBe(today);
    expect(CrazyPlanInputSchema.parse(request)).toEqual(request);
    expect(CrazyPlanInputSchema.safeParse({ ...request, benchmarkChoice: undefined }).success).toBe(
      false,
    );
    expect(CrazyPlanInputSchema.safeParse({ ...request, sessions: 5 }).success).toBe(false);
    const plan = generated();
    expect(CrazyPlanPreviewSchema.parse(plan)).toEqual(plan);
  });

  it.each([
    [5000, 42],
    [10000, 42],
    [HALF_MARATHON_M, 56],
    [MARATHON_M, 84],
  ] as const)('cự ly %s chuyển sang plan thường ở ngày %s', (distance, minimumDays) => {
    expect(generated(input(minimumDays - 1, distance)).branch).toBe('crazy');
    expect(generateCrazyPlan(input(minimumDays, distance))).toEqual({
      ok: false,
      error: { code: 'CRAZY_TOO_LONG', branch: 'use_standard', suggestion: 'standard' },
    });
  });
  it.each([0, -1])('từ chối race ở ngày %s', (day) => {
    expect(generateCrazyPlan(input(day))).toEqual({
      ok: false,
      error: { code: 'RACE_NOT_IN_FUTURE' },
    });
  });

  it('HM 10/01: xếp test 5K ngày 19/12, E hồi phục 20/12 rồi tăng tải và taper đúng ngày', () => {
    const snapshot = input(24, HALF_MARATHON_M, { benchmarkChoice: 'retest' });
    const plan = generated(snapshot);
    expect(plan).toMatchObject({
      daysToRace: 24,
      status: 'benchmark_pending',
      advisory: 'REGENERATE_AFTER_TEST',
      goal: null,
      benchmark: { status: 'test_scheduled', test: { date: '2026-12-19', distanceM: 5000 } },
      taper: { startDate: '2026-12-31' },
      race: { date: '2027-01-10' },
    });
    expect(plan.blocks).toEqual(
      expect.arrayContaining([
        { kind: 'test_recovery', startDate: '2026-12-19', endDate: '2026-12-20' },
        { kind: 'build', startDate: '2026-12-21', endDate: '2026-12-30' },
        { kind: 'taper', startDate: '2026-12-31', endDate: '2027-01-09' },
      ]),
    );
    const workouts = plan.weeks.flatMap((week) => week.workouts);
    expect(workouts.find(({ date }) => date === '2026-12-19')?.segments).toEqual([
      expect.objectContaining({ zone: 'E' }),
      expect.objectContaining({ zone: 'test', distanceM: 5000 }),
      expect.objectContaining({ zone: 'E' }),
    ]);
    expect(workouts.find(({ date }) => date === '2026-12-20')).toMatchObject({
      purpose: 'recovery',
      segments: [expect.objectContaining({ zone: 'E' })],
    });
    expect(
      workouts.flatMap(({ segments }) => segments).some(({ target }) => target.method === 'pace'),
    ).toBe(false);
    expect(CrazyPlanPreviewSchema.parse(plan)).toEqual(plan);
  });

  it('tính mục tiêu từ ngày test đã chọn khi kết quả về sau ngày chạy', () => {
    const snapshot = input(24, HALF_MARATHON_M, {
      today: '2026-12-20',
      benchmark: { ...benchmark, date: '2026-12-19' },
      completedTestDate: '2026-12-19',
      benchmarkChoice: 'retest',
    });
    const plan = generated(snapshot);
    expect(plan).toMatchObject({
      daysToRace: 21,
      benchmark: { status: 'reuse' },
      goal: { daysToRace: 22 },
    });
    expect(plan.weeks[0]?.workouts[0]).toMatchObject({ date: '2026-12-20', purpose: 'recovery' });
    expect(plan.weeks[0]!.endDate).toBe('2026-12-20');
    expect(plan.weeks[0]!.fullWeekDistanceM).not.toBe(plan.weeks[1]!.fullWeekDistanceM);
    expect(plan.taper.referenceWeekM).toBe(plan.weeks[1]!.fullWeekDistanceM);
    expect(validatePlan({ kind: 'crazy', plan, snapshot }, ready).approvable).toBe(true);
  });

  it('xếp test từ ngày mai, dời sang tuần sau nếu gym chân chặn, dùng 3K dưới 20 km/tuần', () => {
    const snapshot = input(24, HALF_MARATHON_M, {
      benchmark: null,
      weeklyKm: Array<number>(12).fill(19),
      legGymWeekdays: [5],
      availability: [1, 2, 3, 4, 6].map((weekday) => ({ weekday, maxMinutes: 120 })),
    });
    const plan = generated(snapshot);
    expect(plan.benchmark).toMatchObject({
      status: 'test_scheduled',
      test: { date: '2026-12-21', distanceM: 3000 },
    });
    expect(validatePlan({ kind: 'crazy', plan, snapshot }, ready).approvable).toBe(true);
  });

  it('giữ 10 ngày taper nếu không đủ chỗ cho test và hồi phục, rồi dùng lại mốc khi có thể', () => {
    const snapshot = input(11, HALF_MARATHON_M, { benchmarkChoice: 'retest' });
    const plan = generated(snapshot);
    expect(plan.benchmark.status).toBe('reuse');
    expect(plan.goal?.daysToRace).toBe(11);
    expect(plan.taper.startDate).toBe(addDays(today, 1));
    const missing = input(11, HALF_MARATHON_M, { benchmark: null, heartRate: {} });
    const easy = generated(missing);
    expect(easy).toMatchObject({ status: 'easy_only', benchmark: { status: 'none' }, goal: null });
    expect(
      easy.weeks
        .flatMap(({ workouts }) => workouts.flatMap(({ segments }) => segments))
        .every(({ zone, target }) => zone === 'E' && target.method === 'rpe'),
    ).toBe(true);
    expect(validatePlan({ kind: 'crazy', plan: easy, snapshot: missing }, ready).approvable).toBe(
      true,
    );
  });

  it('còn 6 ngày: giữ phần taper còn lại và kiểm hạn mốc 42 ngày', () => {
    const fresh = input(6, HALF_MARATHON_M, {
      benchmark: { ...benchmark, date: addDays(today, -42) },
    });
    const stale = input(6, HALF_MARATHON_M, {
      benchmark: { ...benchmark, date: addDays(today, -43) },
    });
    expect(generated(fresh)).toMatchObject({
      branch: 'taper_only',
      goal: { daysToRace: 6 },
      benchmark: { status: 'reuse' },
      taper: { startDate: today },
    });
    expect(generated(stale)).toMatchObject({
      branch: 'taper_only',
      goal: null,
      benchmark: { status: 'none', flags: [expect.objectContaining({ code: 'STALE' })] },
    });
  });

  it.each([{ temperatureC: 29 }, { sleepHoursNightBefore: 5 }, { legGymWithin48h: true }])(
    'đề xuất test lại khi mốc có cờ %j, vẫn tôn trọng lựa chọn dùng lại',
    (flagged) => {
      const plan = generated(
        input(24, HALF_MARATHON_M, { benchmark: { ...benchmark, ...flagged } }),
      );
      expect(plan.benchmark).toMatchObject({ status: 'reuse', recommendedChoice: 'retest' });
    },
  );

  it.each([{ sleepHoursNightBefore: 5 }, { legGymWithin48h: true }])(
    'ghi lý do tiến bộ bằng 0 khi dùng lại mốc có cờ %j',
    (flagged) => {
      const snapshot = input(24, HALF_MARATHON_M, { benchmark: { ...benchmark, ...flagged } });
      const plan = generated(snapshot);
      expect(plan.goal?.steps.find(({ code }) => code === 'PROGRESS')).toMatchObject({
        deltaS: 0,
        inputs: { capFraction: 0, suppressionReason: 'PROGRESS_SUPPRESSED_BENCHMARK_NOT_FRESH' },
      });
      expect(CrazyPlanPreviewSchema.parse(plan)).toEqual(plan);
      expect(
        validatePlan({ kind: 'crazy', plan, snapshot }, ready).results.find(
          ({ code }) => code === 'V12',
        ),
      ).toMatchObject({
        status: 'pass',
      });
    },
  );

  it.each([6, 10])('ghi lý do tiến bộ bằng 0 khi cả lịch %s ngày chỉ còn taper', (days) => {
    const snapshot = input(days);
    const plan = generated(snapshot);
    expect(plan.goal?.steps.find(({ code }) => code === 'PROGRESS')).toMatchObject({
      deltaS: 0,
      inputs: { capFraction: 0, suppressionReason: 'PROGRESS_SUPPRESSED_TAPER_ONLY' },
    });
    expect(CrazyPlanPreviewSchema.parse(plan)).toEqual(plan);
    expect(
      validatePlan({ kind: 'crazy', plan, snapshot }, ready).results.find(
        ({ code }) => code === 'V12',
      ),
    ).toMatchObject({
      status: 'pass',
    });
  });

  it.each([11, 12])('vẫn tính tiến bộ khi còn 1–2 ngày tăng tải trong lịch %s ngày', (days) => {
    const progress = generated(input(days)).goal?.steps.find(({ code }) => code === 'PROGRESS');
    expect(progress).toMatchObject({ inputs: { capFraction: 0.005 } });
    expect(progress?.deltaS).toBeLessThan(0);
    expect(progress?.inputs).not.toHaveProperty('suppressionReason');
  });

  it.each([
    [HALF_MARATHON_M, 55, 150],
    [MARATHON_M, 65, 180],
  ])(
    'chạy dài taper cự ly %s có thể vượt 90 phút trong giới hạn cự ly',
    (distance, weeklyKm, capMinutes) => {
      const snapshot = input(6, distance, {
        longestRunKm: 26,
        weeklyKm: Array<number>(12).fill(weeklyKm),
        availability: [{ weekday: 7, maxMinutes: 220 }],
      });
      const plan = generated(snapshot);
      const longRun = plan.weeks
        .flatMap(({ workouts }) => workouts)
        .find(({ phase, purpose }) => phase === 'taper' && purpose === 'long_endurance');
      expect(longRun?.durationS).toBeGreaterThan(90 * 60);
      expect(longRun?.durationS).toBeLessThanOrEqual(capMinutes * 60);
      expect(validatePlan({ kind: 'crazy', plan, snapshot }, ready).approvable).toBe(true);
    },
  );

  it.each([27, 28, 42])('áp trần tiến bộ theo %s ngày', (days) => {
    const goal = generated(input(days)).goal!;
    expect(goal.daysToRace).toBe(days);
    const progress = goal.steps.find(({ code }) => code === 'PROGRESS')!;
    expect(progress.deltaS).toBe(days === 27 ? -Math.floor(goal.steps[0]!.deltaS * 0.005) : 0);
    expect(goal.notes.includes('PROGRESS_RULE_PENDING')).toBe(days >= 28);
  });

  it('Full dưới 24 km chạy dài vẫn có plan về đích và gợi ý HM', () => {
    expect(generated(input(42, MARATHON_M, { longestRunKm: 23.9 }))).toMatchObject({
      goal: null,
      goalUnavailableReason: 'CRAZY_MARATHON_FINISH_ONLY',
      suggestedRaceDistanceM: HALF_MARATHON_M,
    });
    expect(generated(input(42, MARATHON_M, { longestRunKm: 24 })).goal).not.toBeNull();
  });

  it('PAR-Q+ chỉ xếp E theo HR/RPE dù có yêu cầu test lại', () => {
    const snapshot = input(24, HALF_MARATHON_M, {
      parQPositive: true,
      benchmarkChoice: 'retest',
      heartRate: {},
    });
    const plan = generated(snapshot);
    expect(plan).toMatchObject({ status: 'easy_only', advisory: 'CONSULT_DOCTOR', goal: null });
    expect(
      plan.weeks
        .flatMap(({ workouts }) => workouts.flatMap(({ segments }) => segments))
        .every(({ target, zone }) => target.method === 'rpe' && zone === 'E'),
    ).toBe(true);
    expect(validatePlan({ kind: 'crazy', plan, snapshot }, ready).approvable).toBe(true);
  });

  it('V13 tái sinh theo lựa chọn mốc của snapshot và phát hiện plan đã sửa', () => {
    const snapshot = input(24, HALF_MARATHON_M, { benchmarkChoice: 'retest' });
    const plan = generated(snapshot);
    expect(validatePlan({ kind: 'crazy', plan, snapshot }, ready).approvable).toBe(true);
    expect(
      validatePlan(
        { kind: 'crazy', plan, snapshot: { ...snapshot, benchmarkChoice: 'reuse' } },
        ready,
      ).results.find(({ code }) => code === 'V13'),
    ).toMatchObject({
      status: 'fail',
      violations: [expect.objectContaining({ reason: 'NOT_REPRODUCIBLE' })],
    });
  });

  it('V02 chặn khi xoá test đã lên lịch cho lựa chọn test lại', () => {
    const snapshot = input(24, HALF_MARATHON_M, { benchmarkChoice: 'retest' });
    const plan = generated(snapshot);
    const changed = {
      ...plan,
      weeks: plan.weeks.map((week) => ({
        ...week,
        workouts: week.workouts.filter(({ purpose }) => purpose !== 'benchmark_test'),
      })),
    };
    expect(
      validatePlan({ kind: 'crazy', plan: changed, snapshot }, ready).results.find(
        ({ code }) => code === 'V02',
      ),
    ).toMatchObject({
      status: 'fail',
      violations: [expect.objectContaining({ reason: 'BENCHMARK_TEST_MISSING' })],
    });
  });

  it('V09 vẫn chặn thay đổi độ dài và tổng mức giảm của taper', () => {
    const snapshot = input(6);
    const plan = generated(snapshot);
    const changed = { ...plan, taper: { ...plan.taper, startDate: addDays(today, 1) }, weeks: [] };
    expect(
      validatePlan({ kind: 'crazy', plan: changed, snapshot }, ready).results.find(
        ({ code }) => code === 'V09',
      ),
    ).toMatchObject({
      status: 'fail',
      violations: [
        expect.objectContaining({ reason: 'TAPER_LENGTH' }),
        expect.objectContaining({ reason: 'TAPER_VOLUME_LOW' }),
      ],
    });
  });

  it('lấy mốc taper sau khi xếp test lại ở tuần thứ hai', () => {
    const snapshot = input(26, HALF_MARATHON_M, {
      today: '2026-12-21',
      race: { distanceM: HALF_MARATHON_M, date: '2027-01-16' },
      benchmarkChoice: 'retest',
      weeklyKm: Array<number>(12).fill(5),
      availability: [
        { weekday: 1, maxMinutes: 45 },
        { weekday: 2, maxMinutes: 45 },
      ],
    });
    const plan = generated(snapshot);
    expect(
      validatePlan({ kind: 'crazy', plan, snapshot }, ready).results.find(
        ({ code }) => code === 'V09',
      ),
    ).toMatchObject({ status: 'pass', actual: 40 });
    expect(plan.benchmark).toMatchObject({
      status: 'test_scheduled',
      test: { date: '2026-12-28', distanceM: 3000 },
    });
    expect(plan.taper.referenceWeekM).toBe(5500);
  });

  it('dùng mức nền khi bài test và ngày bắt đầu taper rơi vào cùng một tuần', () => {
    const snapshot = input(43, HALF_MARATHON_M, {
      today: '2026-12-21',
      race: { distanceM: HALF_MARATHON_M, date: '2027-02-02' },
      benchmarkChoice: 'retest',
      weeklyKm: Array<number>(12).fill(2.1),
      availability: [
        { weekday: 1, maxMinutes: 45 },
        { weekday: 2, maxMinutes: 45 },
      ],
    });
    const plan = generated(snapshot);
    expect(plan.benchmark).toMatchObject({
      status: 'test_scheduled',
      test: { date: '2027-01-18' },
    });
    expect(plan.taper).toMatchObject({ startDate: '2027-01-23', referenceWeekM: 2100 });
    expect(
      validatePlan({ kind: 'crazy', plan, snapshot }, ready).results.find(
        ({ code }) => code === 'V09',
      ),
    ).toMatchObject({ status: 'pass' });
  });

  it('dùng lại mốc nếu lịch chờ test không xếp được taper', () => {
    const snapshot = input(27, HALF_MARATHON_M, {
      today: '2026-12-19',
      race: { distanceM: HALF_MARATHON_M, date: '2027-01-15' },
      benchmarkChoice: 'retest',
      weeklyKm: Array<number>(12).fill(0.005),
      availability: [
        { weekday: 4, maxMinutes: 75 },
        { weekday: 5, maxMinutes: 28 },
        { weekday: 6, maxMinutes: 58 },
      ],
      longRunWeekday: 1,
      legGymWeekdays: [4],
      upperGymWeekdays: [],
    });
    const plan = generated(snapshot);
    expect(plan.benchmark.status).toBe('reuse');
    expect(
      validatePlan({ kind: 'crazy', plan, snapshot }, ready).results.find(
        ({ code }) => code === 'V09',
      ),
    ).toMatchObject({ status: 'pass', actual: 50 });
  });

  it('giữ ít nhất 75% thời gian E khi tuần test có chạy dài trong taper', () => {
    const snapshot = input(11, 5000, {
      today: '2026-12-22',
      race: { date: '2027-01-02', distanceM: 5000 },
      benchmarkChoice: 'retest',
      weeklyKm: Array<number>(12).fill(5),
      availability: [
        { weekday: 7, maxMinutes: 45 },
        { weekday: 5, maxMinutes: 45 },
        { weekday: 4, maxMinutes: 67 },
        { weekday: 2, maxMinutes: 45 },
      ],
    });
    const plan = generated(snapshot);
    expect(plan.benchmark.status).toBe('test_scheduled');
    expect(
      validatePlan({ kind: 'crazy', plan, snapshot }, ready).results.find(
        ({ code }) => code === 'V05',
      )?.status,
    ).toBe('pass');
  });
});

describe('mọi plan Crazy sinh ra qua V01–V15', () => {
  it.each(['reuse', 'retest', 'missing', 'stale', 'par_q'] as const)('mốc %s', (state) => {
    const branches = new Set<string>();
    fc.assert(
      fc.property(
        fc.constantFrom([5000, 41], [10000, 41], [HALF_MARATHON_M, 55], [MARATHON_M, 83]),
        fc.integer({ min: 1, max: 83 }),
        fc.integer({ min: 0, max: 6 }),
        fc.array(fc.integer({ min: 5, max: 75 }), { minLength: 12, maxLength: 12 }),
        fc.uniqueArray(
          fc.record({
            weekday: fc.integer({ min: 1, max: 7 }),
            maxMinutes: fc.integer({ min: 45, max: 220 }),
          }),
          { minLength: 1, maxLength: 7, selector: ({ weekday }) => weekday },
        ),
        fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: 3 }),
        ([distanceM, maxDays], offset, shift, weeklyKm, availability, legGymWeekdays) => {
          const days = ((offset - 1) % maxDays) + 1;
          const start = addDays(today, shift);
          const snapshot = input(days, distanceM, {
            today: start,
            race: { distanceM, date: addDays(start, days) },
            weeklyKm,
            availability,
            legGymWeekdays,
            parQPositive: state === 'par_q',
            benchmarkChoice: state === 'retest' ? 'retest' : 'reuse',
            benchmark:
              state === 'missing'
                ? null
                : state === 'stale'
                  ? { ...benchmark, date: addDays(start, -43) }
                  : benchmark,
          });
          const result = generateCrazyPlan(snapshot);
          expect(JSON.stringify(generateCrazyPlan(snapshot))).toBe(JSON.stringify(result));
          if (!result.ok) {
            expect(['TAPER_VOLUME_UNSCHEDULABLE', 'NO_TRAINING_VOLUME']).toContain(
              result.error.code,
            );
            return;
          }
          branches.add(result.value.branch);
          const planUnderCheck = { kind: 'crazy', plan: result.value, snapshot } as const;
          const check = validatePlan(planUnderCheck, ready);
          expect(JSON.stringify(validatePlan(planUnderCheck, ready))).toBe(JSON.stringify(check));
          expect(check.results.filter(({ status }) => status === 'fail')).toEqual([]);
          expect(check.approvable).toBe(true);
          expect(result.value.weeks.every(({ recovery }) => !recovery)).toBe(true);
        },
      ),
      { numRuns: 240 },
    );
    expect(branches).toEqual(new Set(['crazy', 'taper_only']));
  });
});
