import { LocalDateSchema, type FitActivity, type NewActivity } from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { twoUsers } from '../../testing/repos';
import { createAnalysisService } from '.';

const asOf = '2026-12-17T00:00:00.000Z';
const date = (day: string) => LocalDateSchema.parse(day);

function run(day: string, over: Partial<NewActivity> = {}): NewActivity {
  return {
    source: 'garmin',
    sourceActivityId: day,
    startAt: `${day}T00:00:00.000Z`,
    localDate: date(day),
    sport: 'running',
    name: null,
    durationS: 2700.5,
    distanceM: 1000,
    elevationGainM: null,
    avgHr: 170,
    maxHr: 190,
    fitObjectKey: null,
    shoeId: null,
    metrics: null,
    metricsVersion: null,
    laps: [],
    ...over,
  };
}

function fit(day: string, hr: number): FitActivity {
  return {
    session: {
      startAt: `${day}T00:00:00.000Z`,
      distanceM: 1000,
      timerS: 257,
      elapsedS: 257,
      avgHr: hr,
      maxHr: hr,
      avgCadenceSpm: 172,
    },
    records: [
      { t: 0, distanceM: 0, hr, cadenceSpm: 172 },
      { t: 257, distanceM: 1000, hr, cadenceSpm: 172 },
    ],
    laps: [],
    timerEvents: [],
  };
}

describe('analysis trên D1', () => {
  it('đọc summary và lap, dùng RPE mới nhất tính tới asOf, lưu phiên bản cùng JSON', async () => {
    const { a, aId, b } = await twoUsers();
    const saved = await a.activities.upsert(
      run('2026-12-15', {
        metrics: { efficiency: 1.02 },
        metricsVersion: 1,
        laps: [
          { lapIndex: 0, distanceM: 1000, durationS: 257, avgHr: 170, maxHr: 189, avgCadence: 172 },
        ],
      }),
    );
    if (!saved.ok) throw new Error(saved.error);
    const id = saved.value.id;
    for (const [checkinId, rpe, day] of [
      ['old', 8, '2026-12-15'],
      ['latest', 0, '2026-12-16'],
      ['future', 9, '2026-12-18'],
    ] as const) {
      await env.DB.prepare(
        'INSERT INTO checkins (id, user_id, activity_id, rpe, client_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(checkinId, aId, id, rpe, checkinId, `${day}T00:00:00.000Z`)
        .run();
    }
    const analysis = createAnalysisService(a);
    const first = await analysis.read(id, { asOf });
    expect(first).toMatchObject({
      ok: true,
      value: {
        sessionRpe: { status: 'ok', value: 0, inputs: { rpe: 0, durationS: 2700.5 } },
        segments: { status: 'ok', value: { laps: [{ paceSPerKm: 257, avgHr: 170 }], km: [] } },
        hrTime: { status: 'insufficient_data' },
      },
    });
    expect(await a.activities.get(id)).toMatchObject({ value: { metrics: { efficiency: 1.02 } } });
    expect(await createAnalysisService(b).refresh(id, { asOf })).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(await analysis.refresh(id, { asOf })).toEqual(first);
    expect(await a.activities.get(id)).toMatchObject({
      value: { metricsVersion: 1, metrics: first.ok && first.value },
    });
    if (!first.ok) throw new Error(first.error);
    expect(await b.activities.saveMetrics(id, first.value)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(
      await a.activities.saveMetrics(id, {
        ...first.value,
        sessionRpe: { ...first.value.sessionRpe, formula: 'á'.repeat(500_000) },
      }),
    ).toEqual({ ok: false, error: 'metrics_too_large' });
    expect(await a.activities.get(id)).toMatchObject({ value: { metrics: first.value } });
  });

  it('so pace từ snapshot V1, bỏ buổi cùng ngày, ngoài cửa sổ, legacy và người khác', async () => {
    const { a, b } = await twoUsers();
    const analysis = createAnalysisService(a);
    const before = '2026-12-15';
    const target = await a.activities.upsert(run(before));
    if (!target.ok) throw new Error(target.error);

    for (const [day, hr] of [
      ['2026-10-19', 180],
      ['2026-10-20', 175],
      ['2026-11-01', 177],
      ['2026-11-02', 176],
      ['2026-12-14', 176],
      ['2026-12-15', 210],
    ] as const) {
      const row = await a.activities.upsert(run(day, { sourceActivityId: `other-${day}` }));
      if (!row.ok) throw new Error(row.error);
      expect((await analysis.refresh(row.value.id, { asOf, fit: fit(day, hr) })).ok).toBe(true);
    }
    const legacy = await a.activities.upsert(
      run('2026-12-13', {
        metricsVersion: 1,
        metrics: { kmSplits: [{ distanceM: 1000, durationS: 257, avgHr: 240 }] },
      }),
    );
    expect(legacy.ok).toBe(true);
    const otherUser = await b.activities.upsert(run('2026-12-14'));
    if (!otherUser.ok) throw new Error(otherUser.error);
    expect(
      (
        await createAnalysisService(b).refresh(otherUser.value.id, {
          asOf,
          fit: fit('2026-12-14', 240),
        })
      ).ok,
    ).toBe(true);

    const context = { asOf, targetPaceSPerKm: 257 };
    const computed = await analysis.refresh(target.value.id, { ...context, fit: fit(before, 172) });
    expect(computed).toMatchObject({
      ok: true,
      value: {
        kmSplits: [{ distanceM: 1000, durationS: 257, avgHr: 172 }],
        comparison: { status: 'ok', value: { currentHr: 172, meanHr: 176, deltaHr: -4 } },
      },
    });
    if (!computed.ok) throw new Error(computed.error);
    expect(computed.value.kmSplits).toEqual([{ distanceM: 1000, durationS: 257, avgHr: 172 }]);
    expect(computed.value.comparison.inputs.runs).toHaveLength(4);
    expect(JSON.stringify(computed.value)).not.toMatch(/"records"|"timerEvents"|"gps"/u);
    const fallback = await analysis.read(target.value.id, context);
    expect(fallback).toMatchObject({
      ok: true,
      value: { comparison: computed.value.comparison, segments: computed.value.segments },
    });
  });

  it('dùng LTHR đo còn hạn và trả mã lỗi khi ngữ cảnh sai', async () => {
    const { a } = await twoUsers();
    await a.planProfile.saveItems({ lthr: { bpm: 180, measuredOn: date('2025-12-15') } }, 'garmin');
    const row = await a.activities.upsert(run('2026-12-15'));
    if (!row.ok) throw new Error(row.error);
    const analysis = createAnalysisService(a);
    expect(await analysis.read(row.value.id, { asOf, fit: fit('2026-12-15', 171) })).toMatchObject({
      ok: true,
      value: {
        hrTime: {
          status: 'ok',
          inputs: { reference: { basis: 'lthr', referenceBpm: 180 } },
          value: { zonesS: { Z4: 257 } },
        },
      },
    });
    expect(await analysis.read(row.value.id, { asOf, targetPaceSPerKm: -1 })).toEqual({
      ok: false,
      error: 'invalid_input',
    });
  });

  it('refresh thiếu mẫu giữ chỉ số FIT đã đo khi loại buổi và tham chiếu còn phù hợp', async () => {
    const { a } = await twoUsers();
    const day = '2026-12-15';
    await a.planProfile.saveItems({ lthr: { bpm: 180, measuredOn: date(day) } }, 'garmin');
    const row = await a.activities.upsert(run(day));
    if (!row.ok) throw new Error(row.error);
    const analysis = createAnalysisService(a);
    const measured = fit(day, 160);
    measured.session = { ...measured.session, timerS: 2700, elapsedS: 2700, distanceM: 9000 };
    measured.records = [
      { t: 0, distanceM: 0, hr: 160, cadenceSpm: 172 },
      { t: 1350, distanceM: 4500, hr: 165, cadenceSpm: 172 },
      { t: 2700, distanceM: 9000, hr: 165, cadenceSpm: 172 },
    ];
    const rich = await analysis.refresh(row.value.id, {
      asOf,
      effort: { kind: 'steady' },
      fit: measured,
    });
    if (!rich.ok) throw new Error(rich.error);
    expect(rich.value.hrTime.status).toBe('ok');
    expect(rich.value.drift.status).toBe('ok');
    const sparse = await analysis.refresh(row.value.id, {
      asOf,
      fit: { ...measured, records: [measured.records[0]!] },
    });
    expect(sparse).toMatchObject({
      ok: true,
      value: {
        kmSplits: rich.value.kmSplits,
        segments: rich.value.segments,
        hrTime: rich.value.hrTime,
        drift: rich.value.drift,
      },
    });
    const fallback = await analysis.refresh(row.value.id, { asOf });
    expect(fallback).toMatchObject({
      ok: true,
      value: {
        hrTime: rich.value.hrTime,
        drift: rich.value.drift,
        sessionRpe: { inputs: { durationS: 2700.5, durationKind: 'activity_duration' } },
      },
    });
    await a.planProfile.saveItems({ lthr: { bpm: 179, measuredOn: date(day) } }, 'garmin');
    expect(await analysis.read(row.value.id, { asOf, effort: { kind: 'other' } })).toMatchObject({
      ok: true,
      value: {
        hrTime: { status: 'insufficient_data', inputs: { reference: { referenceBpm: 179 } } },
        drift: { status: 'not_applicable' },
      },
    });
  });

  it('tính lại luồng fallback nếu nguồn đồng bộ thay đổi thời lượng', async () => {
    const { a } = await twoUsers();
    const day = '2026-12-15';
    const row = await a.activities.upsert(run(day));
    if (!row.ok) throw new Error(row.error);
    const analysis = createAnalysisService(a);
    const measured = fit(day, 160);
    measured.session = { ...measured.session, timerS: 0, elapsedS: 2700, distanceM: 9000 };
    measured.records = [
      { t: 0, distanceM: 0, hr: 160, cadenceSpm: 172 },
      { t: 2700, distanceM: 9000, hr: 165, cadenceSpm: 172 },
    ];
    expect(
      await analysis.refresh(row.value.id, { asOf, effort: { kind: 'steady' }, fit: measured }),
    ).toMatchObject({
      ok: true,
      value: { drift: { status: 'ok', inputs: { durationKind: 'activity_duration' } } },
    });
    expect((await a.activities.upsert(run(day, { durationS: 2200 }))).ok).toBe(true);
    expect(await analysis.refresh(row.value.id, { asOf })).toMatchObject({
      ok: true,
      value: { drift: { status: 'not_applicable', inputs: { durationS: 2200 } } },
    });
  });
});
