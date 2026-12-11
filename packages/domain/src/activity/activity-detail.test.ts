import type { FitActivity, FitLap, FitRecord } from '@run-planner/contracts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildActivityDetail } from './activity-detail';

const START = '2030-01-01T00:00:00.000Z';

function session(over: Partial<FitActivity['session']> = {}): FitActivity['session'] {
  return {
    startAt: START,
    timerS: 0,
    elapsedS: 0,
    distanceM: 0,
    avgHr: null,
    maxHr: null,
    avgCadenceSpm: null,
    ...over,
  };
}

function lap(over: Partial<FitLap> = {}): FitLap {
  return {
    startAt: START,
    timerS: 300,
    elapsedS: 300,
    distanceM: 1000,
    avgHr: 150,
    maxHr: 160,
    avgCadenceSpm: 170,
    intensity: 'active',
    wktStepIndex: null,
    ...over,
  };
}

/** Mỗi giây một record, tốc độ không đổi. */
function steadyRecords(seconds: number, mps: number, hr: number, cad: number): FitRecord[] {
  return Array.from({ length: seconds + 1 }, (_, t) => ({
    t,
    distanceM: t * mps,
    hr,
    cadenceSpm: cad,
  }));
}

function activity(over: Partial<FitActivity> = {}): FitActivity {
  return { session: session(), laps: [], records: [], timerEvents: [], ...over };
}

describe('buildActivityDetail · tóm tắt', () => {
  it('lấy số của session, pace = thời gian timer / km', () => {
    const detail = buildActivityDetail(
      activity({
        session: session({
          timerS: 1500,
          elapsedS: 1560,
          distanceM: 5000,
          avgHr: 152,
          maxHr: 171,
          avgCadenceSpm: 176,
        }),
      }),
    );
    // 1500 s / 5 km = 300 s/km (5:00/km).
    expect(detail.summary).toEqual({
      startAt: START,
      distanceM: 5000,
      timerS: 1500,
      elapsedS: 1560,
      paceSPerKm: 300,
      avgHr: 152,
      maxHr: 171,
      avgCadenceSpm: 176,
    });
  });

  it('quãng đường 0 thì pace null', () => {
    const detail = buildActivityDetail(activity({ session: session({ timerS: 600 }) }));
    expect(detail.summary.paceSPerKm).toBeNull();
    expect(detail.kmSplits).toEqual([]);
  });
});

describe('buildActivityDetail · split km', () => {
  it('chạy đều 4 m/s trong 1100 s: 4 km tròn và đoạn lẻ 400 m', () => {
    const detail = buildActivityDetail(activity({ records: steadyRecords(1100, 4, 150, 172) }));
    // 1000 m / 4 m/s = 250 s/km. Tổng 4400 m: 4 km tròn + 400 m lẻ trong 100 s.
    expect(detail.kmSplits).toHaveLength(5);
    for (const [i, split] of detail.kmSplits.slice(0, 4).entries()) {
      expect(split).toEqual({
        km: i + 1,
        distanceM: 1000,
        durationS: 250,
        paceSPerKm: 250,
        avgHr: 150,
        avgCadenceSpm: 172,
        partial: false,
      });
    }
    expect(detail.kmSplits[4]).toEqual({
      km: 5,
      distanceM: 400,
      durationS: 100,
      paceSPerKm: 250,
      avgHr: 150,
      avgCadenceSpm: 172,
      partial: true,
    });
  });

  it('nội suy mốc 1000 m nằm giữa hai record', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: 140, cadenceSpm: 170 },
      { t: 300, distanceM: 900, hr: 150, cadenceSpm: 170 },
      { t: 340, distanceM: 1100, hr: 160, cadenceSpm: 170 },
    ];
    const [km1, rest] = buildActivityDetail(activity({ records })).kmSplits;
    // 1000 m nằm 100/200 quãng giữa t = 300 và 340 → t = 320 s.
    expect(km1?.durationS).toBeCloseTo(320, 9);
    // HR giữ giá trị mẫu tới mẫu kế: 140 trong 300 s, 150 trong 20 s → (140·300 + 150·20) / 320.
    expect(km1?.avgHr).toBeCloseTo((140 * 300 + 150 * 20) / 320, 9);
    expect(rest).toMatchObject({ km: 2, distanceM: 100, partial: true });
    expect(rest?.durationS).toBeCloseTo(20, 9);
    // Mẫu cuối không có khoảng thời gian sau nó, nên 20 s còn lại vẫn là 150 bpm.
    expect(rest?.avgHr).toBeCloseTo(150, 9);
  });

  it('không tính khoảng pause vào thời gian split', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: 150, cadenceSpm: 170 },
      { t: 200, distanceM: 800, hr: 150, cadenceSpm: 170 },
      // Pause 120 s ở 800 m; nhịp tim đo lúc đứng không tính.
      { t: 320, distanceM: 800, hr: 100, cadenceSpm: 0 },
      { t: 370, distanceM: 1000, hr: 150, cadenceSpm: 170 },
    ];
    const detail = buildActivityDetail(
      activity({
        records,
        timerEvents: [
          { t: 0, type: 'start' },
          { t: 200, type: 'stop' },
          { t: 320, type: 'start' },
        ],
      }),
    );
    expect(detail.kmSplits).toHaveLength(1);
    // 200 s trước pause + 50 s sau pause.
    expect(detail.kmSplits[0]?.durationS).toBeCloseTo(250, 9);
    // Mẫu t = 200 rơi vào lúc pause (0 s timer); mẫu t = 320 (100 bpm) giữ 50 s sau pause.
    expect(detail.kmSplits[0]?.avgHr).toBeCloseTo((150 * 200 + 100 * 50) / 250, 9);
  });

  it('stop không có start sau đó: phần sau không tính', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: 150, cadenceSpm: 170 },
      { t: 250, distanceM: 1000, hr: 150, cadenceSpm: 170 },
      { t: 900, distanceM: 1000, hr: 90, cadenceSpm: 0 },
    ];
    const detail = buildActivityDetail(
      activity({ records, timerEvents: [{ t: 250, type: 'stop' }] }),
    );
    expect(detail.kmSplits).toEqual([
      {
        km: 1,
        distanceM: 1000,
        durationS: 250,
        paceSPerKm: 250,
        avgHr: 150,
        avgCadenceSpm: 170,
        partial: false,
      },
    ]);
  });

  it('thiếu HR hoặc cadence: trung bình chỉ trên mẫu có số, không có mẫu nào thì null', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: null, cadenceSpm: null },
      { t: 100, distanceM: 400, hr: 150, cadenceSpm: null },
      { t: 250, distanceM: 1000, hr: null, cadenceSpm: null },
    ];
    const [km1] = buildActivityDetail(activity({ records })).kmSplits;
    expect(km1?.avgHr).toBe(150);
    expect(km1?.avgCadenceSpm).toBeNull();
  });

  it('record không có quãng đường vẫn góp nhịp tim', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: 140, cadenceSpm: 170 },
      { t: 125, distanceM: null, hr: 160, cadenceSpm: 170 },
      { t: 250, distanceM: 1000, hr: 160, cadenceSpm: 170 },
    ];
    const [km1] = buildActivityDetail(activity({ records })).kmSplits;
    expect(km1?.durationS).toBeCloseTo(250, 9);
    expect(km1?.avgHr).toBeCloseTo(150, 9);
  });

  it('quãng đường lùi (nhiễu GPS) không tạo split lặp', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: 150, cadenceSpm: 170 },
      { t: 240, distanceM: 1010, hr: 150, cadenceSpm: 170 },
      { t: 250, distanceM: 990, hr: 150, cadenceSpm: 170 },
      { t: 500, distanceM: 2000, hr: 150, cadenceSpm: 170 },
    ];
    const kms = buildActivityDetail(activity({ records })).kmSplits;
    expect(kms.map((k) => k.km)).toEqual([1, 2]);
    expect(kms.every((k) => !k.partial)).toBe(true);
  });

  it('mọi record đều không có quãng đường thì không có split', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: null, hr: 150, cadenceSpm: 170 },
      { t: 60, distanceM: null, hr: 150, cadenceSpm: 170 },
    ];
    expect(buildActivityDetail(activity({ records })).kmSplits).toEqual([]);
  });

  it('record đầu đã có quãng đường: tính từ mốc 0', () => {
    const records: FitRecord[] = [
      { t: 10, distanceM: 40, hr: 150, cadenceSpm: 170 },
      { t: 250, distanceM: 1000, hr: 150, cadenceSpm: 170 },
    ];
    const [km1] = buildActivityDetail(activity({ records })).kmSplits;
    expect(km1).toMatchObject({ km: 1, distanceM: 1000, durationS: 250, partial: false });
  });

  it('nhiều pause, có stop kép: chỉ tính từ stop đầu tới start kế', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: 140, cadenceSpm: 170 },
      { t: 100, distanceM: 400, hr: 160, cadenceSpm: 170 },
      { t: 160, distanceM: 400, hr: 160, cadenceSpm: 170 },
      { t: 210, distanceM: 600, hr: 160, cadenceSpm: 170 },
      { t: 300, distanceM: 600, hr: 160, cadenceSpm: 170 },
      { t: 400, distanceM: 1000, hr: 160, cadenceSpm: 170 },
    ];
    const timerEvents = [
      { t: 0, type: 'start' as const },
      { t: 100, type: 'stop' as const },
      { t: 130, type: 'stop' as const },
      { t: 160, type: 'start' as const },
      { t: 210, type: 'stop' as const },
      { t: 300, type: 'start' as const },
    ];
    const [km1] = buildActivityDetail(activity({ records, timerEvents })).kmSplits;
    // Bỏ 60 s + 90 s pause: 400 − 150 = 250 s.
    expect(km1?.durationS).toBeCloseTo(250, 9);
    // 140 bpm giữ 100 s, 160 bpm giữ 150 s (sau pause).
    expect(km1?.avgHr).toBeCloseTo((140 * 100 + 160 * 150) / 250, 9);
  });

  it('pause nằm giữa hai mốc km, HR đổi sau pause', () => {
    const records: FitRecord[] = [
      { t: 0, distanceM: 0, hr: 150, cadenceSpm: 170 },
      { t: 375, distanceM: 1500, hr: 150, cadenceSpm: 170 },
      { t: 435, distanceM: 1500, hr: 170, cadenceSpm: 180 },
      { t: 560, distanceM: 2000, hr: 170, cadenceSpm: 180 },
    ];
    const timerEvents = [
      { t: 375, type: 'stop' as const },
      { t: 435, type: 'start' as const },
    ];
    const kms = buildActivityDetail(activity({ records, timerEvents })).kmSplits;
    expect(kms).toHaveLength(2);
    expect(kms[0]?.durationS).toBeCloseTo(250, 9);
    // Km 2: 125 s trước pause (150 bpm) + 125 s sau pause (170 bpm), không tính 60 s đứng.
    expect(kms[1]?.durationS).toBeCloseTo(250, 9);
    expect(kms[1]?.avgHr).toBeCloseTo(160, 9);
    expect(kms[1]?.avgCadenceSpm).toBeCloseTo(175, 9);
  });

  it('bất biến: tổng split bằng quãng đường và thời gian, km liên tục, chỉ split cuối lẻ', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 10 }), fc.integer({ min: 0, max: 60 })), {
          minLength: 1,
          maxLength: 200,
        }),
        (steps) => {
          let t = 0;
          let d = 0;
          const records: FitRecord[] = [{ t: 0, distanceM: 0, hr: 150, cadenceSpm: 170 }];
          for (const [dt, dd] of steps) {
            t += dt;
            d += dd;
            records.push({ t, distanceM: d, hr: 150, cadenceSpm: 170 });
          }
          const kms = buildActivityDetail(activity({ records })).kmSplits;
          const sumD = kms.reduce((s, k) => s + k.distanceM, 0);
          const sumT = kms.reduce((s, k) => s + k.durationS, 0);
          expect(sumD).toBeCloseTo(d, 6);
          // Đoạn lẻ cuối kéo tới record cuối (đứng yên cuối buổi vẫn tính, như timer đồng hồ).
          if (d > 0) expect(sumT).toBeCloseTo(t, 6);
          expect(kms.map((k) => k.km)).toEqual(kms.map((_, i) => i + 1));
          for (const k of kms.slice(0, -1)) {
            expect(k.partial).toBe(false);
            expect(k.distanceM).toBeCloseTo(1000, 6);
          }
        },
      ),
    );
  });

  it('record không theo thứ tự thời gian vẫn ra cùng kết quả', () => {
    const records = steadyRecords(600, 4, 150, 172);
    const shuffled = [...records].reverse();
    expect(buildActivityDetail(activity({ records: shuffled }))).toEqual(
      buildActivityDetail(activity({ records })),
    );
  });
});

describe('buildActivityDetail · lap và bước bài', () => {
  it('lap giữ số đo của FIT, pace từ thời gian timer', () => {
    const detail = buildActivityDetail(
      activity({ laps: [lap({ timerS: 290, distanceM: 1000, avgHr: 155, maxHr: 166 })] }),
    );
    expect(detail.laps).toEqual([
      {
        index: 0,
        kind: 'active',
        distanceM: 1000,
        durationS: 290,
        paceSPerKm: 290,
        avgHr: 155,
        maxHr: 166,
        avgCadenceSpm: 170,
      },
    ]);
    // Lap không thuộc bài workout thì không có bước.
    expect(detail.steps).toEqual([]);
  });

  it('loại lap lấy theo intensity, không gắn nhãn rep', () => {
    const laps = [
      lap({ intensity: 'warmup', wktStepIndex: 0 }),
      lap({ intensity: 'active', wktStepIndex: 1, distanceM: 800, timerS: 200 }),
      lap({ intensity: 'recovery', wktStepIndex: 2, distanceM: 200, timerS: 90 }),
      lap({ intensity: 'interval', wktStepIndex: 1, distanceM: 800, timerS: 198 }),
      lap({ intensity: 'rest', wktStepIndex: 2, distanceM: 0, timerS: 60 }),
      lap({ intensity: 'cooldown', wktStepIndex: 3 }),
      lap({ intensity: null, wktStepIndex: null }),
    ];
    const detail = buildActivityDetail(activity({ laps }));
    expect(detail.laps.map((l) => l.kind)).toEqual([
      'warmup',
      'active',
      'recovery',
      'active',
      'recovery',
      'cooldown',
      'other',
    ]);
    expect(detail.steps.map((s) => [s.stepIndex, s.kind, s.lapIndices])).toEqual([
      [0, 'warmup', [0]],
      [1, 'active', [1]],
      [2, 'recovery', [2]],
      [1, 'active', [3]],
      [2, 'recovery', [4]],
      [3, 'cooldown', [5]],
    ]);
    // 200 s / 0,8 km = 250 s/km; lap nghỉ đứng yên không có pace.
    expect(detail.laps[1]?.paceSPerKm).toBeCloseTo(250, 9);
    expect(detail.laps[4]?.paceSPerKm).toBeNull();
  });

  it('auto-lap cắt một bước thành nhiều lap: gộp lại, HR và cadence trung bình theo thời gian', () => {
    // Bước 1,5 km: auto-lap 1 km ra lap 1 000 m + 500 m (như bài interval thật của Penn).
    const laps = [
      lap({
        wktStepIndex: 3,
        distanceM: 1000,
        timerS: 270,
        avgHr: 170,
        maxHr: 175,
        avgCadenceSpm: 178,
      }),
      lap({
        wktStepIndex: 3,
        distanceM: 500,
        timerS: 135,
        avgHr: 176,
        maxHr: 180,
        avgCadenceSpm: 181,
      }),
      lap({
        wktStepIndex: 4,
        distanceM: 450,
        timerS: 180,
        avgHr: 161,
        maxHr: 170,
        avgCadenceSpm: null,
      }),
    ];
    const [step, next] = buildActivityDetail(activity({ laps })).steps;
    expect(step).toMatchObject({
      stepIndex: 3,
      kind: 'active',
      lapIndices: [0, 1],
      distanceM: 1500,
      durationS: 405,
      paceSPerKm: 270,
      maxHr: 180,
    });
    expect(step?.avgHr).toBeCloseTo((170 * 270 + 176 * 135) / 405, 9);
    expect(step?.avgCadenceSpm).toBeCloseTo((178 * 270 + 181 * 135) / 405, 9);
    expect(next).toMatchObject({ stepIndex: 4, lapIndices: [2], avgCadenceSpm: null });
  });

  it('lap không thuộc bài xen giữa thì tách bước', () => {
    const laps = [lap({ wktStepIndex: 1 }), lap({ wktStepIndex: null }), lap({ wktStepIndex: 1 })];
    const { steps } = buildActivityDetail(activity({ laps }));
    expect(steps.map((s) => s.lapIndices)).toEqual([[0], [2]]);
  });
});

describe('buildActivityDetail · tất định', () => {
  it('gọi hai lần ra cùng kết quả, không sửa đầu vào', () => {
    const input = activity({
      session: session({ timerS: 1100, distanceM: 4400 }),
      laps: [lap({ wktStepIndex: 1 })],
      records: steadyRecords(1100, 4, 150, 172),
      timerEvents: [{ t: 0, type: 'start' }],
    });
    const frozen = JSON.parse(JSON.stringify(input)) as unknown;
    expect(buildActivityDetail(input)).toEqual(buildActivityDetail(input));
    expect(input).toEqual(frozen);
  });
});
