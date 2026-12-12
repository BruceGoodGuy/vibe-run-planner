import type {
  ActivityMetricsV1,
  FitActivity,
  PlanWorkout,
  WorkoutAssessmentSnapshot,
} from '@run-planner/contracts';
import { LocalDateSchema } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { analyzeActivity } from './analysis';
import { compareWorkout, deriveWorkoutCriteria, matchWorkout } from './workout-comparison';

const localDate = LocalDateSchema.parse('2026-12-12');
const startAt = '2026-12-12T00:00:00.000Z';
const activity = { id: 'run', startAt, localDate, source: 'garmin' as const, durationS: 1800 };
const easy: PlanWorkout['segments'][number] = {
  zone: 'E',
  durationS: 300,
  distanceM: 1000,
  target: { method: 'pace', pace: { fastS: 300, slowS: 320 } },
};
const tested: PlanWorkout['segments'][number] = {
  zone: 'test',
  durationS: 1500,
  distanceM: 5000,
  target: { method: 'rpe', min: 9, max: 10 },
};

function workout(
  segments: PlanWorkout['segments'],
  type: PlanWorkout['purpose'] = 'aerobic_endurance',
  test?: { openingMinPaceSPerKm: number; nonSlowingKm: boolean },
): WorkoutAssessmentSnapshot {
  const trace: PlanWorkout['trace'] = {
    purpose: type,
    pace_source: null,
    hr_source: {
      basis: 'hrmax',
      source: 'daniels-hrmax',
      referenceBpm: 189,
      ranges: ['E', 'M', 'T'].map((zone) => ({
        zone: zone as 'E' | 'M' | 'T',
        hr: { name: zone, pctMin: null, pctMax: null, minBpm: 140, maxBpm: 155, condition: null },
      })),
    },
    placement: {
      previousHardHours: null,
      nextHardHours: null,
      previousLegGymHours: null,
      nextLegGymHours: null,
    },
    volume_rule: { weekDistanceM: 0, quality: [] },
    rules: ['V01'],
    adjustments: [],
  };
  return {
    id: 'workout',
    planId: 'plan',
    planRevision: 'a'.repeat(64),
    engineVersion: 1,
    localDate,
    type,
    title: 'Bài mẫu',
    durationS: 1800,
    segments,
    criteria: deriveWorkoutCriteria(segments, trace, test),
  };
}

const empty: ActivityMetricsV1 = analyzeActivity({ activity, history: [] });
const timed = (seconds: number) =>
  ({
    session: {
      startAt,
      elapsedS: seconds,
      timerS: seconds,
      distanceM: 6000,
      avgHr: null,
      maxHr: null,
      avgCadenceSpm: null,
    },
    laps: [],
    records: [],
    timerEvents: [],
  }) satisfies FitActivity;

describe('so từng tiêu chí của bài', () => {
  it('chấm HR 120 ở biên 120 khi timer có phần lẻ', () => {
    const plan = workout([
      {
        ...easy,
        target: {
          method: 'heart_rate',
          zone: {
            name: 'E',
            pctMin: null,
            pctMax: null,
            minBpm: 120,
            maxBpm: 120,
            condition: null,
          },
        },
      },
    ]);
    const fit: FitActivity = {
      ...timed(0.009),
      records: [0, 0.009].map((t) => ({ t, distanceM: null, hr: 120, cadenceSpm: null })),
    };
    const metrics = analyzeActivity({ activity, fit, history: [] });
    expect(compareWorkout({ workout: plan, metrics, distanceM: 0, fit })[0]).toMatchObject({
      status: 'pass',
      threshold: { min: 120, max: 120 },
    });
  });

  it.each([
    [65.1, 217, 'pass'],
    [89.97, 300, 'fail'],
  ] as const)('chấm pace đoạn 300 m trong %s giây với biên %s', (durationS, boundary, status) => {
    const plan = workout([
      { ...easy, target: { method: 'pace', pace: { fastS: boundary, slowS: boundary } } },
    ]);
    const metrics = analyzeActivity({ activity: { ...activity, durationS }, history: [] });
    expect(compareWorkout({ workout: plan, metrics, distanceM: 300 })[0]).toMatchObject({ status });
  });

  it.each([
    ['aerobic_endurance', 'E'],
    ['recovery', 'E'],
    ['long_endurance', 'E'],
    ['race_specific', 'M'],
    ['lactate_threshold', 'T'],
    ['vo2max', 'I'],
    ['running_economy', 'R'],
    ['race_specific', 'HM'],
  ] as const)('chấm pace biên đã lưu cho %s vùng %s', (type, zone) => {
    const plan = workout([{ ...easy, zone }], type);
    const result = compareWorkout({ workout: plan, metrics: empty, distanceM: 6000 });
    expect(result[0]).toMatchObject({
      status: 'pass',
      actual: 300,
      unit: 's/km',
      threshold: { min: 300, max: 320 },
    });
    expect(result[0]?.reason).toContain('nhiệt');
  });

  it.each(['E', 'M', 'T'] as const)('chuyển vùng %s sang HR khi nóng', (zone) => {
    const plan = workout([{ ...easy, zone }]);
    const metrics = analyzeActivity({
      activity,
      history: [],
      temperature: { celsius: 28.01, source: 'manual' },
    });
    const input = { workout: plan, metrics, distanceM: 6000 };
    expect(compareWorkout(input)[0]).toMatchObject({ status: 'insufficient_data', unit: 'bpm' });
    const fit: FitActivity = {
      ...timed(1800),
      records: [0, 1800].map((t) => ({ t, distanceM: null, hr: 155, cadenceSpm: null })),
    };
    expect(compareWorkout({ ...input, fit })[0]).toMatchObject({
      status: 'pass',
      actual: 155,
      coverage: { observedS: 1800, missingS: 0 },
    });
  });

  it.each(['I', 'R', 'HM'] as const)('giữ pace vùng %s khi nóng', (zone) => {
    const metrics = analyzeActivity({
      activity,
      history: [],
      temperature: { celsius: 32, source: 'manual' },
    });
    expect(
      compareWorkout({ workout: workout([{ ...easy, zone }]), metrics, distanceM: 6000 })[0],
    ).toMatchObject({ status: 'pass', unit: 's/km', actual: 300 });
  });

  it('dùng RPE toàn buổi cho bài E một đoạn có mục tiêu RPE', () => {
    const plan = workout([{ ...easy, target: { method: 'rpe', min: 2, max: 4 } }]);
    const metrics = analyzeActivity({ activity, history: [], rpe: 4 });
    expect(compareWorkout({ workout: plan, metrics, distanceM: 6000 })[0]).toMatchObject({
      status: 'pass',
      actual: 4,
      unit: 'RPE',
    });
  });

  it('tính HR đúng trục timer và lưu số giây thiếu mẫu, kể cả khi chỉ có ít dữ liệu', () => {
    const fit: FitActivity = {
      ...timed(100),
      session: { ...timed(100).session, elapsedS: 150 },
      timerEvents: [
        { t: 50, type: 'stop' },
        { t: 100, type: 'start' },
      ],
      records: [
        { t: 0, distanceM: null, hr: null, cadenceSpm: null },
        { t: 40, distanceM: null, hr: 150, cadenceSpm: null },
        { t: 75, distanceM: null, hr: 200, cadenceSpm: null },
        { t: 100, distanceM: null, hr: null, cadenceSpm: null },
        { t: 150, distanceM: null, hr: null, cadenceSpm: null },
      ],
    };
    const metrics = analyzeActivity({
      activity,
      fit,
      history: [],
      temperature: { celsius: 29, source: 'manual' },
    });
    expect(
      compareWorkout({ workout: workout([easy]), metrics, distanceM: 0, fit })[0],
    ).toMatchObject({ status: 'pass', actual: 150, coverage: { observedS: 10, missingS: 90 } });
  });

  it.each([3000, 5000])(
    'chỉ tạo hai tiêu chí test %s khi thiếu cấu hình mở bài và chia sức',
    (distanceM) => {
      const plan = workout([easy, { ...tested, distanceM }, easy], 'benchmark_test');
      const results = compareWorkout({ workout: plan, metrics: empty, distanceM: 0 });
      expect(results.map(({ code }) => code)).toEqual(['test_effort', 'test_conditions']);
    },
  );

  it('chấm các km cùng pace khi phép trừ mốc timer có sai số', () => {
    const plan = workout([tested], 'benchmark_test', {
      openingMinPaceSPerKm: 255.1,
      nonSlowingKm: true,
    });
    const fit: FitActivity = {
      ...timed(1275.5),
      records: [0, 255.1, 510.2, 765.3, 1020.4, 1275.5].map((t, index) => ({
        t,
        distanceM: index * 1000,
        hr: null,
        cadenceSpm: null,
      })),
    };
    const metrics = analyzeActivity({ activity, fit, history: [] });
    const results = compareWorkout({ workout: plan, metrics, distanceM: 5000, fit });
    expect(results.slice(0, 2)).toMatchObject([
      { code: 'test_opening', status: 'pass' },
      { code: 'test_pacing', status: 'pass' },
    ]);
  });

  it('tái tạo canvas với 3 Đạt và 1 Gắn cờ, chỉ dùng km và HR trong đoạn test', () => {
    const plan = workout([easy, tested, easy], 'benchmark_test', {
      openingMinPaceSPerKm: 255,
      nonSlowingKm: true,
    });
    const breaks = [300, 559, 816, 1072, 1327, 1578, 1878];
    const fit: FitActivity = {
      ...timed(1878),
      session: { ...timed(1878).session, distanceM: 7000 },
      records: [0, ...breaks].map((t, i) => ({
        t,
        distanceM: i * 1000,
        hr: i >= 3 && i < 6 ? 177 : 130,
        cadenceSpm: null,
      })),
      laps: ['00:00:00', '00:05:00', '00:26:18'].map((start, i) => ({
        startAt: `2026-12-12T${start}.000Z`,
        wktStepIndex: i,
        distanceM: i === 1 ? 5000 : 1000,
        timerS: i === 1 ? 1278 : 300,
        elapsedS: i === 1 ? 1278 : 300,
        avgHr: null,
        maxHr: null,
        avgCadenceSpm: null,
        intensity: (['warmup', 'active', 'cooldown'] as const)[i]!,
      })),
    };
    const metrics = analyzeActivity({
      activity,
      fit,
      history: [],
      temperature: { celsius: 30, source: 'manual' },
    });
    const input = {
      workout: plan,
      metrics,
      distanceM: 7000,
      fit,
      measuredHrMax: 189,
      conditions: { legGymHoursBefore: 24 },
    };
    const results = compareWorkout(input);
    expect(results).toEqual(compareWorkout(input));
    expect(results).toMatchObject([
      { code: 'test_opening', status: 'pass', actual: 259 },
      { code: 'test_pacing', status: 'pass', actual: [259, 257, 256, 255, 251] },
      { code: 'test_effort', status: 'pass', actual: 177, threshold: { min: 170.1 } },
      {
        code: 'test_conditions',
        status: 'flag',
        actual: { temperatureC: 30, legGymHoursBefore: 24 },
      },
    ]);
  });

  it.each([
    [undefined, true, 28, 'pass', 'insufficient_data'],
    [8, true, 32, 'fail', 'flag'],
    [9, false, 32.01, 'pass', 'fail'],
    [undefined, false, undefined, 'insufficient_data', 'insufficient_data'],
  ] as const)(
    'gắng sức RPE %s, xác nhận %s và nhiệt %s',
    (rpe, confirmedEffort, celsius, effort, heat) => {
      const metrics = analyzeActivity({
        activity,
        history: [],
        rpe,
        temperature: celsius === undefined ? undefined : { celsius, source: 'manual' },
      });
      const results = compareWorkout({
        workout: workout([easy, tested, easy], 'benchmark_test'),
        metrics,
        distanceM: 0,
        confirmedEffort,
      });
      expect(results.map(({ status }) => status)).toEqual([effort, heat]);
    },
  );

  it('thiếu bước hoặc repeat gộp thì chưa chấm rep', () => {
    const rep = { ...easy, zone: 'I' as const };
    const plan = workout([easy, rep, rep, easy], 'vo2max');
    const fit: FitActivity = {
      ...timed(1200),
      laps: ['warmup', 'active', 'active', 'cooldown'].map((intensity, i) => ({
        startAt: `2026-12-12T00:${String(i * 5).padStart(2, '0')}:00.000Z`,
        wktStepIndex: [0, 1, 1, 2][i]!,
        distanceM: 1000,
        timerS: 300,
        elapsedS: 300,
        avgHr: null,
        maxHr: null,
        avgCadenceSpm: null,
        intensity: intensity as 'warmup' | 'active' | 'cooldown',
      })),
    };
    const metrics = analyzeActivity({ activity, fit, history: [] });
    expect(
      compareWorkout({ workout: plan, metrics, distanceM: 4000, fit }).slice(1, 3),
    ).toMatchObject([{ status: 'insufficient_data' }, { status: 'insufficient_data' }]);
  });
});

describe('ghép theo bằng chứng loại bài và timer toàn buổi', () => {
  const a = workout([easy]);
  const b = { ...a, id: 'other', durationS: 1600 };
  const type = { type: a.type, source: 'manual' } as const;

  it('chọn ứng viên gần nhất và để hòa chưa ghép', () => {
    expect(matchWorkout([a, b], type, 1670)).toMatchObject({ status: 'matched', workout: b });
    expect(matchWorkout([b, a], type, 1700)).toMatchObject({ reason: 'duration_tie' });
  });

  it('từ chối thiếu loại, khác loại hoặc thiếu thời lượng', () => {
    expect(matchWorkout([a], undefined, 1800)).toMatchObject({ reason: 'missing_workout_type' });
    expect(matchWorkout([a], type, 0)).toMatchObject({ reason: 'missing_duration' });
    expect(matchWorkout([a], { ...type, type: 'recovery' }, 1800)).toMatchObject({
      reason: 'no_candidate',
    });
  });
});
