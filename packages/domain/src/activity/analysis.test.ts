import {
  LocalDateSchema,
  type ActivityAnalysisInput,
  type FitActivity,
} from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { analyzeActivity } from './analysis';

const date = (day: string) => LocalDateSchema.parse(day);
const startAt = '2026-12-15T00:00:00.000Z';
const input: ActivityAnalysisInput = {
  activity: {
    id: 'today',
    localDate: date('2026-12-15'),
    startAt,
    source: 'garmin',
    durationS: 2800,
  },
  history: [],
};

const fit = (
  records: readonly [t: number, distanceM: number | null, hr: number | null][],
  timerS = 2700,
  elapsedS = timerS,
): FitActivity => ({
  session: {
    startAt,
    timerS,
    elapsedS,
    distanceM: 5000,
    avgHr: null,
    maxHr: null,
    avgCadenceSpm: null,
  },
  records: records.map(([t, distanceM, hr]) => ({ t, distanceM, hr, cadenceSpm: 172 })),
  timerEvents: [],
  laps: [],
});

function history(activityId: string, day: string, avgHr: number) {
  return {
    activityId,
    localDate: date(day),
    kmSplits: [{ durationS: 257, distanceM: 1000, avgHr }],
  };
}

describe('chỉ số sau buổi chạy', () => {
  it('Test 5K: tải 405, mốc 21:18 có cờ HOT, HR 171,5 so với 176', () => {
    const result = analyzeActivity({
      ...input,
      fit: fit([
        [0, 0, 165],
        [259, 1000, 170],
        [516, 2000, 174],
        [772, 3000, 177],
        [1027, 4000, null],
      ]),
      rpe: 9,
      effort: { kind: 'test_or_race', measuredTimeS: 1278 },
      temperature: { celsius: 30, source: 'manual' },
      targetPaceSPerKm: 257,
      history: [
        history('1', '2026-10-20', 175),
        history('2', '2026-10-21', 177),
        history('3', '2026-11-21', 176),
        history('4', '2026-12-14', 176),
        history('old', '2026-10-19', 200),
        history('same', '2026-12-15', 200),
      ],
    });
    expect(result.sessionRpe).toMatchObject({
      status: 'ok',
      value: 405,
      version: 1,
      source: ['checkin', 'fit_timer', 'Foster 2001', 'Haddad 2017'],
    });
    expect(result.heat).toMatchObject({
      status: 'ok',
      value: { measuredTimeS: 1278, flags: ['HOT'] },
    });
    expect(result.comparison).toMatchObject({
      status: 'ok',
      value: { currentHr: 171.5, meanHr: 176, deltaHr: -4.5, conclusion: 'below_baseline' },
    });
    expect(result.drift).toMatchObject({ status: 'not_applicable' });
    expect(result.segments).toMatchObject({
      status: 'ok',
      value: {
        km: [
          { paceSPerKm: 259, avgCadenceSpm: 172 },
          { paceSPerKm: 257 },
          { paceSPerKm: 256 },
          { paceSPerKm: 255 },
        ],
      },
    });
  });

  it('thời gian đồng bộ khi thiếu timer FIT, giữ giây lẻ và RPE 0', () => {
    const current = {
      ...input,
      activity: { ...input.activity, durationS: 2700.5 },
      fit: fit([], 0),
    };
    expect(analyzeActivity({ ...current, rpe: 0 }).sessionRpe).toMatchObject({
      status: 'ok',
      value: 0,
    });
    expect(analyzeActivity({ ...current, rpe: 6 }).sessionRpe).toMatchObject({
      status: 'ok',
      value: 270.05,
      source: ['checkin', 'garmin', 'Foster 2001', 'Haddad 2017'],
      inputs: { durationS: 2700.5, durationKind: 'activity_duration' },
    });
    expect(analyzeActivity(current).sessionRpe).toMatchObject({
      status: 'insufficient_data',
      reason: 'missing_rpe',
    });
  });

  it.each([
    [28, []],
    [28.01, ['HOT']],
    [32, ['HOT']],
    [32.01, ['TOO_HOT']],
    [undefined, ['TEMPERATURE_UNKNOWN']],
  ] as const)('giữ mốc đo và gắn cờ nhiệt ở %s°C', (celsius, flags) => {
    expect(
      analyzeActivity({
        ...input,
        effort: { kind: 'test_or_race', measuredTimeS: 1278 },
        temperature: celsius === undefined ? undefined : { celsius, source: 'manual' },
      }).heat,
    ).toMatchObject({ status: 'ok', value: { measuredTimeS: 1278, flags } });
  });

  it('cắt đúng nửa timer, giữ HR theo thời gian, ngừng mẫu tại pause và đếm giây thiếu', () => {
    const result = analyzeActivity({
      ...input,
      effort: { kind: 'steady' },
      heartRate: { measuredHrMax: 200 },
      fit: {
        ...fit(
          [
            [2720, 8000, 190],
            [0, 0, 150],
            [1000, 3000, 160],
            [1010, 3000, 120],
            [1120, 3300, 177],
            [1520, 4500, null],
            [2120, 6200, 184],
          ],
          2620,
          2720,
        ),
        timerEvents: [
          { t: 1000, type: 'stop' },
          { t: 1100, type: 'start' },
        ],
      },
    });
    const expectedFirstHr = (1000 * 150 + 290 * 177) / 1290;
    const expectedSecondHr = (110 * 177 + 600 * 184) / 710;
    expect(result.drift).toMatchObject({
      status: 'ok',
      inputs: {
        halves: [
          {
            durationS: 1310,
            distanceM: 4170,
            avgHr: expectedFirstHr,
            observedS: 1290,
            missingS: 20,
          },
          {
            durationS: 1310,
            distanceM: 3830,
            avgHr: expectedSecondHr,
            observedS: 710,
            missingS: 600,
          },
        ],
      },
      flags: ['HR_COVERAGE_PARTIAL'],
    });
    if (result.drift.status !== 'ok') throw new Error('Thiếu drift');
    expect(result.drift.value).toBeCloseTo(
      100 * (1 - 3830 / expectedSecondHr / (4170 / expectedFirstHr)),
    );
    expect(result.hrTime).toMatchObject({
      status: 'ok',
      flags: ['HR_COVERAGE_PARTIAL'],
      value: {
        observedS: 2000,
        missingS: 620,
        outsideS: 0,
        overlapMtS: 400,
        zonesS: { E: 1000, M: 0, T: 600 },
      },
    });
  });

  it('chia vùng Friel khi có cả hai tham chiếu và đếm riêng bpm ngoài vùng Daniels', () => {
    const data = fit(
      [
        [0, 0, 159],
        [100, 300, 160],
        [200, 600, 185],
        [300, 900, 170],
      ],
      300,
    );
    expect(
      analyzeActivity({ ...input, fit: data, heartRate: { measuredHrMax: 200 } }).hrTime,
    ).toMatchObject({
      status: 'ok',
      flags: [],
      value: { outsideS: 200, overlapMtS: 0, missingS: 0, zonesS: { E: 0, M: 100, T: 0 } },
    });
    expect(
      analyzeActivity({ ...input, fit: data, heartRate: { lthr: 180, measuredHrMax: 200 } }).hrTime,
    ).toMatchObject({
      status: 'ok',
      value: { outsideS: 0, zonesS: { Z1: 0, Z2: 200, Z3: 0, Z4: 0, Z5: 100 } },
    });
  });

  it('drift không áp dụng ở đúng 40 phút và không đủ dữ liệu nếu một nửa mất HR hoặc quãng đường', () => {
    const steady = { ...input, effort: { kind: 'steady' as const } };
    expect(analyzeActivity({ ...steady, fit: fit([], 2400) }).drift).toMatchObject({
      status: 'not_applicable',
    });
    expect(
      analyzeActivity({
        ...steady,
        fit: fit([
          [0, 0, 150],
          [1350, 4000, null],
          [2700, 8000, 150],
        ]),
      }).drift,
    ).toMatchObject({
      status: 'insufficient_data',
      flags: ['HR_COVERAGE_PARTIAL'],
      inputs: {
        halves: [
          { observedS: 1350, missingS: 0 },
          { observedS: 0, missingS: 1350 },
        ],
      },
    });
    expect(
      analyzeActivity({
        ...steady,
        fit: fit([
          [0, 0, 150],
          [1350, 4000, 150],
          [2700, 4000, 150],
        ]),
      }).drift,
    ).toMatchObject({
      status: 'insufficient_data',
      reason: 'missing_half_distance',
    });
  });

  it('mẫu trùng không kéo dài HR và có thể tính với độ phủ thấp', () => {
    const result = analyzeActivity({
      ...input,
      heartRate: { measuredHrMax: 200 },
      fit: fit([
        [0, 0, 140],
        [0, 0, 177],
        [1, 4, null],
      ]),
    });
    expect(result.hrTime).toMatchObject({
      status: 'ok',
      value: { observedS: 1, missingS: 2699, overlapMtS: 1 },
    });
  });

  it('giữ đủ quãng đường của record trùng timer và loại điểm ngoài timer', () => {
    const result = analyzeActivity({
      ...input,
      effort: { kind: 'steady' },
      fit: fit([
        [0, 0, 150],
        [1350, 3900, 160],
        [1350, 4000, 160],
        [2700, 8000, 170],
        [2750, 9000, 170],
      ]),
    });
    expect(result.drift).toMatchObject({
      status: 'ok',
      inputs: { halves: [{ distanceM: 4000 }, { distanceM: 4000 }] },
    });
    expect(result.kmSplits).toHaveLength(8);
  });

  it('dùng chung trục cho split, drift và vùng HR khi FIT thiếu sự kiện pause', () => {
    const result = analyzeActivity({
      ...input,
      rpe: 9,
      effort: { kind: 'steady' },
      heartRate: { measuredHrMax: 200 },
      fit: fit(
        [
          [0, 0, 150],
          [1420, 4000, 160],
          [2800, 8000, 170],
        ],
        2700,
        2800,
      ),
    });
    expect(result.sessionRpe).toMatchObject({ status: 'ok', value: 405 });
    expect(result.kmSplits).toEqual([]);
    expect(result.drift).toMatchObject({ status: 'insufficient_data', reason: 'unreliable_timer' });
    expect(result.hrTime).toMatchObject({
      status: 'insufficient_data',
      reason: 'unreliable_timer',
      inputs: { observedS: 0, missingS: 2700 },
    });
  });

  it('giữ quãng đường điểm cuối ở cùng giây với timer lẻ', () => {
    const result = analyzeActivity({
      ...input,
      heartRate: { measuredHrMax: 200 },
      fit: fit(
        [
          [0, 0, 150],
          [257, 1000, 160],
          [258, 1100, 160],
        ],
        256.5,
      ),
    });
    expect(result.kmSplits).toEqual([{ distanceM: 1000, durationS: 256.5, avgHr: 150 }]);
    expect(result.hrTime).toMatchObject({ status: 'ok', value: { observedS: 256.5, missingS: 0 } });
  });

  it('thiếu timer FIT vẫn dùng mẫu đã quan sát trên phần có dữ liệu', () => {
    const result = analyzeActivity({
      ...input,
      activity: { ...input.activity, durationS: 2700 },
      effort: { kind: 'steady' },
      heartRate: { measuredHrMax: 200 },
      fit: fit(
        [
          [0, 0, 150],
          [1350, 4000, 160],
          [2600, 7800, null],
        ],
        0,
        2600,
      ),
    });
    expect(result.hrTime).toMatchObject({
      status: 'ok',
      value: { observedS: 2600, missingS: 100 },
      flags: ['HR_COVERAGE_PARTIAL'],
    });
    expect(result.drift).toMatchObject({
      status: 'ok',
      inputs: {
        halves: [
          { observedS: 1350, missingS: 0 },
          { observedS: 1250, missingS: 100 },
        ],
      },
    });
  });

  it('giữ được hai biên pace lẻ và không đánh dấu chưa kết luận khi |Δ| = s', () => {
    const result = analyzeActivity({
      ...input,
      targetPaceSPerKm: 256.04,
      storedKmSplits: [
        { distanceM: 1000, durationS: 251.04, avgHr: 170 },
        { distanceM: 1000, durationS: 261.04, avgHr: 174 },
        { distanceM: 1000, durationS: 261.04001, avgHr: 230 },
      ],
      history: [
        history('a', '2026-12-01', 169),
        history('b', '2026-12-02', 169),
        history('c', '2026-12-03', 169),
        history('d', '2026-12-04', 173),
      ],
    });
    expect(result.comparison).toMatchObject({
      status: 'ok',
      value: {
        currentHr: 172,
        meanHr: 170,
        sampleSdHr: 2,
        deltaHr: 2,
        conclusion: 'above_baseline',
      },
    });
  });

  it('lấy cả hai biên pace, trọng số theo mét và mỗi buổi lịch sử có một giá trị', () => {
    const historyRows = [
      {
        ...history('a', '2026-10-20', 170),
        kmSplits: Array.from({ length: 8 }, () => ({
          durationS: 260,
          distanceM: 1000,
          avgHr: 170,
        })),
      },
      history('b', '2026-12-01', 170),
      history('c', '2026-12-02', 168),
      history('d', '2026-12-03', 172),
    ];
    const current = {
      ...input,
      history: historyRows,
      targetPaceSPerKm: 257,
      storedKmSplits: [
        { distanceM: 1000, durationS: 252, avgHr: 170 },
        { distanceM: 500, durationS: 131, avgHr: 173 },
        { distanceM: 1000, durationS: 262.001, avgHr: 199 },
        { distanceM: 1000, durationS: 251.999, avgHr: 199 },
      ],
    };
    expect(analyzeActivity(current).comparison).toMatchObject({
      status: 'ok',
      value: {
        currentHr: 171,
        meanHr: 170,
        sampleSdHr: Math.sqrt(8 / 3),
        conclusion: 'inconclusive',
      },
    });
    expect(analyzeActivity({ ...current, history: historyRows.slice(1) }).comparison).toMatchObject(
      {
        status: 'insufficient_data',
        reason: 'not_enough_prior_runs',
      },
    );
    expect(
      analyzeActivity({
        ...current,
        history: historyRows.map((row) => ({
          ...row,
          kmSplits: [{ distanceM: 1000, durationS: 257, avgHr: 171 }],
        })),
      }).comparison,
    ).toMatchObject({
      status: 'ok',
      value: { deltaHr: 0, sampleSdHr: 0, conclusion: 'at_baseline' },
    });
  });
});
