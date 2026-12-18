import {
  LocalDateSchema,
  PerformanceSchema,
  PlanReadinessResultSchema,
  ProfileFactsSchema,
  type ProfileFacts,
} from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { evaluatePlanReadiness } from './readiness';

const date = (value: string) => LocalDateSchema.parse(value);
const clock = { now: '2026-12-11T08:00:00.000Z', today: date('2026-12-11') };
const full: ProfileFacts = {
  attemptId: 'attempt-1',
  race: {
    distanceM: 10000,
    date: date('2027-02-20'),
    startTime: '06:00',
    elevationGainM: 15,
    confirmedOn: date('2026-11-20'),
  },
  history: {
    syncedAt: '2026-12-10T08:00:00.000Z',
    weeklyKm: Array<number>(12).fill(25),
    weeklyRunCount: Array<number>(12).fill(3),
    longestRunKm: 13,
  },
  benchmark: {
    activityId: 'test-1',
    candidate: {
      date: date('2026-12-08'),
      distanceM: 5000,
      timeS: 1265,
      elevationGainM: 5,
      gpsStable: true,
      rpe: 9,
    },
  },
  hrMaxMeasurements: [{ activityId: 'test-1', measuredOn: date('2026-12-08'), bpm: 190, rpe: 9 }],
  restingHr: { measuredOn: date('2026-12-10'), bpm: 52 },
  availability: {
    confirmedOn: date('2026-11-20'),
    days: [{ weekday: 7, maxMinutes: 90 }],
    longRunWeekday: 7,
  },
  gym: { confirmedOn: date('2026-11-20'), legWeekdays: [], upperWeekdays: [], source: 'penn' },
  pain: { attemptId: 'attempt-1', confirmedOn: clock.today, locations: { 'gối trái': 3 } },
  injuries: { attemptId: 'attempt-1', confirmedOn: clock.today, entries: [] },
  parQ: {
    version: '2023',
    confirmedOn: date('2026-12-01'),
    answers: [false, false, false, false, false, false, false],
  },
};

const evaluate = (changes: Partial<ProfileFacts> = {}, time = clock) =>
  evaluatePlanReadiness({ ...full, ...changes }, time);
const item = (evaluation: ReturnType<typeof evaluate>, code: string) =>
  evaluation.requiredItems.find((entry) => entry.code === code);

describe('evaluatePlanReadiness', () => {
  it('từ chối timestamp quan sát không hợp lệ, kể cả khi không có hạn dùng', () => {
    expect(() =>
      evaluate({
        raceTemperature: {
          raceDate: full.race!.date,
          startTime: full.race!.startTime,
          temperatureC: 25,
          observedAt: 'invalid',
          source: 'climate_average',
        },
      }),
    ).toThrow(RangeError);
  });

  it('không dùng peak có RPE 6 làm HRmax dù Penn xác nhận', () => {
    const result = evaluate({
      hrMaxMeasurements: [{ activityId: 'low-effort', measuredOn: clock.today, bpm: 200, rpe: 6 }],
      effortConfirmations: [{ activityId: 'low-effort', confirmedOn: clock.today }],
    });
    expect(result.heartRate).toEqual({});
    expect(item(result, 'heart_rate')?.status).toBe('missing');
  });

  it('trả đủ 12 mục bắt buộc, 5 mục tuỳ chọn và trạng thái nhiệt riêng', () => {
    expect(ProfileFactsSchema.parse(full)).toEqual(full);
    const result = evaluate();
    expect(PlanReadinessResultSchema.parse(result)).toEqual(result);
    expect(result.decision).toBe('ready');
    expect(result.requiredItems).toHaveLength(12);
    expect(result.requiredItems.every(({ status }) => status === 'ok')).toBe(true);
    expect(result.optionalItems.map(({ code, status }) => [code, status])).toEqual([
      ['night_hrv', 'missing'],
      ['sleep', 'missing'],
      ['run_checkin', 'missing'],
      ['shoe_distance', 'missing'],
      ['personal_best', 'missing'],
    ]);
    expect(evaluate()).toStrictEqual(result);
  });

  it.each([
    ['race', { race: undefined }, 'blocked'],
    ['weekly_km', { history: { ...full.history!, weeklyKm: undefined } }, 'blocked'],
    ['weekly_run_count', { history: { ...full.history!, weeklyRunCount: undefined } }, 'blocked'],
    ['longest_run', { history: { ...full.history!, longestRunKm: undefined } }, 'blocked'],
    ['benchmark', { benchmark: undefined }, 'benchmark_pending'],
    ['heart_rate', { hrMaxMeasurements: [] }, 'blocked'],
    ['resting_hr', { restingHr: undefined }, 'blocked'],
    ['availability', { availability: undefined }, 'blocked'],
    ['gym', { gym: undefined }, 'blocked'],
    ['pain', { pain: undefined }, 'blocked'],
    ['injury', { injuries: undefined }, 'blocked'],
    ['par_q', { parQ: undefined }, 'blocked'],
  ] satisfies [string, Partial<ProfileFacts>, string][])(
    'thiếu %s thì báo đúng mục và nhánh',
    (code, changes, decision) => {
      const result = evaluate(changes);
      expect(
        result.requiredItems.filter(({ status }) => status === 'missing').map((i) => i.code),
      ).toEqual([code]);
      expect(item(result, code)?.supplement).toEqual(expect.any(String));
      expect(result.decision).toBe(decision);
    },
  );

  it('còn hạn đúng biên 6 tuần, 12 tháng, 7 ngày và 48 giờ', () => {
    const changes: Partial<ProfileFacts> = {
      benchmark: {
        ...full.benchmark!,
        candidate: { ...full.benchmark!.candidate, date: date('2026-10-30') },
      },
      hrMaxMeasurements: [{ ...full.hrMaxMeasurements![0]!, measuredOn: date('2025-12-11') }],
      restingHr: { bpm: 52, measuredOn: date('2026-12-04') },
      history: { ...full.history!, syncedAt: '2026-12-09T08:00:00.000Z' },
      parQ: { ...full.parQ!, confirmedOn: date('2025-12-11') },
    };
    expect(evaluate(changes).decision).toBe('ready');
    expect(item(evaluate(changes), 'benchmark')).toMatchObject({
      observedAt: '2026-10-30',
      expiresAt: clock.today,
      source: 'garmin_checkin',
    });
    const after = evaluate(changes, { now: '2026-12-12T08:00:00.000Z', today: date('2026-12-12') });
    expect(
      after.requiredItems.filter(({ status }) => status === 'expired').map(({ code }) => code),
    ).toEqual([
      'weekly_km',
      'weekly_run_count',
      'longest_run',
      'benchmark',
      'heart_rate',
      'resting_hr',
      'par_q',
    ]);
    expect(after.decision).toBe('blocked');
    expect(
      item(evaluate(changes, { ...clock, now: '2026-12-11T08:00:00.001Z' }), 'weekly_km')?.status,
    ).toBe('expired');
    expect(
      evaluate({
        benchmark: {
          ...changes.benchmark!,
          candidate: { ...changes.benchmark!.candidate, date: date('2026-10-29') },
        },
      }).decision,
    ).toBe('benchmark_pending');
  });

  it('loại dữ liệu đo, đồng bộ và xác nhận ở tương lai', () => {
    const future = date('2026-12-12');
    const result = evaluate({
      history: { ...full.history!, syncedAt: '2026-12-11T08:00:00.001Z' },
      benchmark: { ...full.benchmark!, candidate: { ...full.benchmark!.candidate, date: future } },
      hrMaxMeasurements: [{ ...full.hrMaxMeasurements![0]!, measuredOn: future }],
      restingHr: { bpm: 52, measuredOn: future },
      lthr: { measuredOn: future, bpm: 170 },
      pain: { ...full.pain!, confirmedOn: future },
      parQ: { ...full.parQ!, confirmedOn: future },
    });
    expect(
      result.requiredItems.filter(({ status }) => status === 'missing').map(({ code }) => code),
    ).toEqual([
      'weekly_km',
      'weekly_run_count',
      'longest_run',
      'benchmark',
      'heart_rate',
      'resting_hr',
      'pain',
      'par_q',
    ]);
    expect(result.decision).toBe('blocked');
  });

  it('hỏi lại đau và chấn thương theo lượt, kể cả đã trả lời trong ngày', () => {
    const result = evaluate({ attemptId: 'attempt-2' });
    expect(item(result, 'pain')?.status).toBe('expired');
    expect(item(result, 'injury')?.status).toBe('expired');
    expect(result.decision).toBe('blocked');
    expect(evaluate({ pain: { ...full.pain!, locations: {} } }).decision).toBe('ready');
  });

  it('chọn HRmax cao nhất có bằng chứng và xác nhận đúng activity', () => {
    const measurements = [
      full.hrMaxMeasurements![0]!,
      { activityId: 'other', measuredOn: date('2026-12-09'), bpm: 200 },
      { activityId: 'unverified', measuredOn: date('2026-12-10'), bpm: 225 },
    ];
    expect(evaluate({ hrMaxMeasurements: measurements }).heartRate).toEqual({ measuredHrMax: 190 });
    expect(evaluate({ hrMaxMeasurements: measurements.slice(1) }).heartRate).toEqual({});
    const result = evaluate({
      hrMaxMeasurements: measurements,
      effortConfirmations: [{ activityId: 'other', confirmedOn: clock.today }],
    });
    expect(result.heartRate).toEqual({ measuredHrMax: 200 });
    expect(item(result, 'heart_rate')).toMatchObject({
      source: 'penn_confirmed',
      status: 'ok',
      observedAt: '2026-12-09',
    });
  });

  it('xác nhận của Penn bổ sung bằng chứng hết sức, vẫn xét đường chạy và khả năng tra VDOT', () => {
    const candidate = { ...full.benchmark!.candidate, rpe: undefined };
    const benchmark = { ...full.benchmark!, candidate };
    expect(evaluate({ benchmark }).decision).toBe('benchmark_pending');
    expect(
      evaluate({
        benchmark: {
          ...benchmark,
          candidate: { ...candidate, measuredHrMax: 100, secondHalfAvgHr: 100 },
        },
      }).decision,
    ).toBe('benchmark_pending');
    expect(
      evaluate({ benchmark: { ...benchmark, candidate: { ...candidate, secondHalfAvgHr: 171 } } })
        .decision,
    ).toBe('ready');
    const effortConfirmations = [{ activityId: 'test-1', confirmedOn: clock.today }];
    const result = evaluate({ benchmark, effortConfirmations });
    expect(result.decision).toBe('ready');
    expect(result.benchmark).toMatchObject({ effortConfirmedByPenn: true });
    expect(item(result, 'benchmark')?.source).toBe('penn_confirmed');
    for (const invalid of [
      { elevationGainM: 30 },
      { gpsStable: false },
      { distanceM: 4000 },
      { timeS: 6000 },
    ]) {
      expect(
        evaluate({
          benchmark: { ...benchmark, candidate: { ...candidate, ...invalid } },
          effortConfirmations,
        }).decision,
      ).toBe('benchmark_pending');
    }
    expect(
      evaluate({
        benchmark,
        effortConfirmations: [{ activityId: 'other', confirmedOn: clock.today }],
      }).decision,
    ).toBe('benchmark_pending');
  });

  it('ưu tiên LTHR còn hạn, hết hạn sau ngày kỷ niệm thì dùng HRmax', () => {
    const lthr = { measuredOn: date('2025-12-11'), bpm: 170 };
    expect(evaluate({ lthr }).heartRate).toMatchObject({ lthr: 170 });
    expect(item(evaluate({ lthr }), 'heart_rate')?.expiresAt).toBe(clock.today);
    const expired = { ...lthr, measuredOn: date('2025-12-10') };
    expect(evaluate({ lthr: expired }).heartRate).toEqual({ measuredHrMax: 190 });
    expect(item(evaluate({ lthr: expired, hrMaxMeasurements: [] }), 'heart_rate')?.status).toBe(
      'expired',
    );
    const leap = evaluate(
      { lthr: { ...lthr, measuredOn: date('2024-02-29') } },
      {
        today: date('2025-02-28'),
        now: '2025-02-28T08:00:00.000Z',
      },
    );
    expect(item(leap, 'heart_rate')).toMatchObject({ status: 'ok', expiresAt: '2025-02-28' });
  });

  it('PAR-Q+ dương chỉ cho E, vẫn cần nhịp tim nghỉ và xác nhận PAR-Q+ còn hạn', () => {
    const parQ = {
      ...full.parQ!,
      answers: [true, false, false, false, false, false, false] as const,
    };
    const changes = { parQ, benchmark: undefined, hrMaxMeasurements: [] };
    expect(evaluate(changes)).toMatchObject({
      decision: 'easy_only',
      advisory: 'CONSULT_DOCTOR',
      easyIntensity: { method: 'rpe', min: 2, max: 3 },
    });
    expect(
      evaluate({ ...changes, lthr: { measuredOn: clock.today, bpm: 170 } }).easyIntensity,
    ).toEqual({ method: 'heart_rate', basis: 'lthr' });
    expect(evaluate({ ...changes, restingHr: undefined }).decision).toBe('blocked');
    expect(
      evaluate({ ...changes, parQ: { ...parQ, confirmedOn: date('2025-12-10') } }).decision,
    ).toBe('blocked');
  });

  it('chọn nguồn nhiệt theo cửa sổ 10 ngày và xử lý dự báo hết hạn như thiếu', () => {
    const race = { ...full.race!, date: date('2026-12-21') };
    const forecast = {
      source: 'weather_forecast' as const,
      raceDate: race.date,
      startTime: race.startTime,
      temperatureC: 27.5,
      observedAt: '2026-12-10T08:00:00.000Z',
    };
    const missing = evaluate({ race });
    expect(missing).toMatchObject({
      decision: 'ready',
      raceTemperature: { status: 'missing' },
      raceTemperatureC: null,
    });
    expect(evaluate({ race, raceTemperature: forecast })).toMatchObject({
      decision: 'ready',
      raceTemperature: { status: 'ok' },
      raceTemperatureC: 27.5,
    });
    const expired = evaluate(
      { race, raceTemperature: forecast },
      { ...clock, now: '2026-12-11T08:00:00.001Z' },
    );
    expect(expired).toMatchObject({
      decision: 'ready',
      raceTemperature: { status: 'expired' },
      raceTemperatureC: null,
    });
    expect(
      evaluate({ race, raceTemperature: { ...forecast, source: 'climate_average' } })
        .raceTemperature.status,
    ).toBe('missing');
    expect(
      evaluate({
        raceTemperature: { ...forecast, raceDate: full.race!.date, source: 'climate_average' },
      }).raceTemperature.status,
    ).toBe('ok');
    expect(
      evaluate({ race, raceTemperature: { ...forecast, startTime: '07:00' } }).raceTemperature
        .status,
    ).toBe('missing');
  });

  it('hiện HRV có đủ 14 đêm và giữ PB tách khỏi mốc hiện tại', () => {
    const personalBest = {
      performance: { distanceM: 5000, timeS: 1200 },
      measuredOn: date('2025-01-01'),
    };
    const result = evaluate({
      benchmark: undefined,
      personalBest,
      nightHrv: { nights: 14, measuredOn: clock.today },
    });
    expect(
      result.optionalItems.filter(({ status }) => status === 'ok').map(({ code }) => code),
    ).toEqual(['night_hrv', 'personal_best']);
    expect(
      evaluate({ nightHrv: { nights: 13, measuredOn: clock.today } }).optionalItems[0]?.status,
    ).toBe('missing');
    expect(result.decision).toBe('benchmark_pending');
  });

  it('Zod từ chối dữ liệu ngoài miền và câu trả lời PAR-Q+ thiếu', () => {
    expect(PerformanceSchema.safeParse({ distanceM: 5000, timeS: 1200 }).success).toBe(true);
    expect(PerformanceSchema.safeParse({ distanceM: 5000, timeS: 0 }).success).toBe(false);
    expect(
      ProfileFactsSchema.safeParse({ ...full, pain: { ...full.pain, locations: { gối: 11 } } })
        .success,
    ).toBe(false);
    expect(
      ProfileFactsSchema.safeParse({ ...full, parQ: { ...full.parQ, answers: [false] } }).success,
    ).toBe(false);
  });

  describe('chế độ Cơ bản (T59)', () => {
    const result5k = {
      date: date('2026-11-29'),
      distanceM: 5000,
      timeS: 1500,
      allOut: true,
      flat: true,
      confirmedOn: clock.today,
    } as const;
    const basic: Partial<ProfileFacts> = {
      planMode: { mode: 'basic', confirmedOn: clock.today },
      history: undefined,
      benchmark: undefined,
      hrMaxMeasurements: undefined,
      restingHr: undefined,
      gym: undefined,
      selfHistory: { weeklyKm: 20, weeklyRunCount: 3, longestRunKm: 10, confirmedOn: clock.today },
    };

    it('người mới chỉ khai lịch sử là lập được plan chờ test, miễn nhịp tim, tim nghỉ và gym', () => {
      const result = evaluate(basic);
      expect(PlanReadinessResultSchema.parse(result)).toBeTruthy();
      expect(result.decision).toBe('benchmark_pending');
      expect(result.planMode).toBe('basic');
      expect(result.paceBasis).toBe('benchmark');
      expect(result.waived).toEqual(['heart_rate', 'resting_hr', 'gym']);
      expect(item(result, 'weekly_km')).toMatchObject({ status: 'ok', source: 'penn' });
      expect(item(result, 'heart_rate')?.status).toBe('missing');
    });

    it('chế độ Nâng cao với cùng dữ liệu vẫn bị chặn', () => {
      const result = evaluate({
        ...basic,
        planMode: { mode: 'advanced', confirmedOn: clock.today },
      });
      expect(result.decision).toBe('blocked');
      expect(result.waived).toEqual([]);
    });

    it('thành tích tự khai hết sức, đường phẳng, trong 6 tuần làm mốc', () => {
      const recent = evaluate({ ...basic, selfResult: result5k });
      expect(recent.decision).toBe('ready');
      expect(recent.paceBasis).toBe('self_reported_result');
      expect(recent.benchmark).toMatchObject({ distanceM: 5000, timeS: 1500, rpe: 9 });
      expect(item(recent, 'benchmark')).toMatchObject({ status: 'ok', source: 'penn' });
    });

    it.each([
      ['không hết sức', { allOut: false }],
      ['đường không phẳng', { flat: false }],
      ['cũ hơn 6 tuần', { date: date('2026-10-01') }],
    ])('thành tích tự khai %s thì xử lý như chưa có mốc', (_, change) => {
      const result = evaluate({ ...basic, selfResult: { ...result5k, ...change } });
      expect(result.decision).toBe('benchmark_pending');
      expect(result.paceBasis).toBe('benchmark');
      expect(result.benchmark).toBeNull();
    });

    it('mốc có bằng chứng được ưu tiên hơn số tự khai', () => {
      const result = evaluate({
        ...basic,
        selfResult: result5k,
        benchmark: full.benchmark,
        hrMaxMeasurements: full.hrMaxMeasurements,
      });
      expect(result.paceBasis).toBe('benchmark');
      expect(result.benchmark?.timeS).toBe(1265);
    });

    it('lịch sử tự khai hết hạn sau 28 ngày; có lịch sử Garmin còn hạn thì dùng Garmin', () => {
      const stale = evaluate({
        ...basic,
        selfHistory: {
          weeklyKm: 20,
          weeklyRunCount: 3,
          longestRunKm: 10,
          confirmedOn: date('2026-11-12'),
        },
      });
      expect(item(stale, 'weekly_km')?.status).toBe('expired');
      expect(stale.decision).toBe('blocked');
      const garmin = evaluate({ ...basic, history: full.history });
      expect(item(garmin, 'weekly_km')).toMatchObject({ status: 'ok', source: 'garmin' });
    });
  });
});
