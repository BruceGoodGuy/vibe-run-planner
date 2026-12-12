import {
  LocalDateSchema,
  type FitActivity,
  type NewActivity,
  type PlanWorkout,
} from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { twoUsers } from '../../testing/repos';
import { createAnalysisService } from '.';

const asOf = '2026-12-17T00:00:00.000Z';
const date = (day: string) => LocalDateSchema.parse(day);
const comparisonDay = '2026-12-15';
const easyEvidence = { type: 'aerobic_endurance', source: 'manual' } as const;

async function seedPlan(
  userId: string,
  status = 'active',
  activatedAt: string | null = '2026-12-14T00:00:00.000Z',
) {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO plans (id, user_id, kind, status, name, engine_version, inputs_snapshot, inputs_hash, validation, created_at, activated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      userId,
      'normal',
      status,
      'Plan mẫu',
      1,
      '{}',
      'hash',
      JSON.stringify({ revision: 'a'.repeat(64) }),
      '2026-12-13T00:00:00.000Z',
      activatedAt,
    )
    .run();
  return id;
}

const easySegment = {
  zone: 'E',
  durationS: 257,
  distanceM: 1000,
  target: { method: 'pace', pace: { fastS: 250, slowS: 265 } },
} satisfies PlanWorkout['segments'][number];

async function seedWorkout(
  userId: string,
  planId: string,
  seq: number,
  options: {
    day?: string;
    durationS?: number;
    type?: PlanWorkout['purpose'];
    segments?: string;
    stopLimitS?: number;
  } = {},
) {
  const id = crypto.randomUUID();
  const type = options.type ?? 'aerobic_endurance';
  const trace = {
    purpose: type,
    pace_source: null,
    hr_source: null,
    volume_rule: { weekDistanceM: 0, quality: [] },
    placement: {
      previousHardHours: null,
      nextHardHours: null,
      previousLegGymHours: null,
      nextLegGymHours: null,
    },
    rules: ['V01'],
    adjustments: [],
    ...(options.stopLimitS === undefined
      ? {}
      : { unpaced_easy_limit: { maxDurationS: options.stopLimitS, evidence: 'app_rule' } }),
  } satisfies PlanWorkout['trace'];
  await env.DB.prepare(
    'INSERT INTO workouts (id, plan_id, user_id, local_date, seq, type, title, structure, planned_duration_s, trace, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      planId,
      userId,
      options.day ?? comparisonDay,
      seq,
      type,
      'Bài mẫu',
      options.segments ?? JSON.stringify([easySegment]),
      options.durationS ?? 257,
      JSON.stringify(trace),
      'planned',
    )
    .run();
  return id;
}

async function storedRun(
  user: Awaited<ReturnType<typeof twoUsers>>['a'],
  sourceActivityId = 'comparison',
) {
  const created = await user.activities.upsert(run(comparisonDay, { sourceActivityId }));
  if (!created.ok) throw new Error(created.error);
  return created.value.id;
}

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
    const write = {
      expected: {
        matchedWorkoutId: null,
        localDate: date('2026-12-15'),
        startAt: run('2026-12-15').startAt,
      },
      matchedWorkoutId: null,
    };
    expect(await b.activities.saveMetrics(id, first.value, write)).toEqual({
      ok: false,
      error: 'comparison_changed',
    });
    expect(
      await a.activities.saveMetrics(
        id,
        {
          ...first.value,
          sessionRpe: { ...first.value.sessionRpe, formula: 'á'.repeat(500_000) },
        },
        write,
      ),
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

describe('ghép với kế hoạch trên D1', () => {
  it('dùng plan được kích hoạt trước lúc chạy, cùng ngày và loại, theo timer FIT', async () => {
    const { a, aId, bId } = await twoUsers();
    const archived = await seedPlan(aId, 'archived');
    const future = await seedPlan(aId, 'active', '2026-12-16T00:00:00.000Z');
    const draft = await seedPlan(aId, 'draft', null);
    const other = await seedPlan(bId);
    const wanted = await seedWorkout(aId, archived, 0);
    await Promise.all([
      seedWorkout(aId, archived, 1, { durationS: 2700 }),
      seedWorkout(aId, archived, 2, { type: 'recovery' }),
      seedWorkout(aId, archived, 3, { day: '2026-12-14' }),
      seedWorkout(aId, future, 0),
      seedWorkout(aId, draft, 0),
      seedWorkout(bId, other, 0),
    ]);
    const id = await storedRun(a);
    const service = createAnalysisService(a);
    const context = { asOf, workoutType: easyEvidence, fit: fit(comparisonDay, 150) };
    const preview = await service.read(id, context);
    expect(preview).toMatchObject({
      ok: true,
      value: {
        workoutComparison: { status: 'matched', workout: { id: wanted, planId: archived } },
      },
    });
    expect(await a.activities.get(id)).toMatchObject({ value: { matchedWorkoutId: null } });
    expect(await service.refresh(id, context)).toEqual(preview);
    expect(await a.activities.get(id)).toMatchObject({ value: { matchedWorkoutId: wanted } });
    expect(await service.refresh(id, { asOf })).toMatchObject({
      value: {
        workoutComparison: {
          status: 'matched',
          basis: 'retained_measurements',
          results: [{ actual: 257 }],
        },
      },
    });
  });

  it('giữ bản bài và kết quả khi bài đã ghép bị sửa hoặc chuyển ngày', async () => {
    const { a, aId } = await twoUsers();
    const plan = await seedPlan(aId);
    const workout = await seedWorkout(aId, plan, 0);
    const id = await storedRun(a);
    const service = createAnalysisService(a);
    const context = { asOf, workoutType: easyEvidence, fit: fit(comparisonDay, 150) };
    const first = await service.refresh(id, context);
    if (!first.ok || first.value.workoutComparison?.status !== 'matched')
      throw new Error('Chưa ghép.');
    const original = first.value.workoutComparison;
    await env.DB.prepare('UPDATE activities SET metrics = ? WHERE id = ? AND user_id = ?')
      .bind(
        JSON.stringify({
          ...first.value,
          workoutComparison: {
            ...original,
            workout: { ...original.workout, maxDurationS: null },
          },
        }),
        id,
        aId,
      )
      .run();
    expect(await service.read(id, context)).toMatchObject({
      value: { workoutComparison: { status: 'matched', basis: 'current' } },
    });
    await env.DB.prepare(
      'UPDATE workouts SET structure = ?, local_date = ? WHERE id = ? AND user_id = ?',
    )
      .bind(
        JSON.stringify([
          { ...easySegment, target: { method: 'pace', pace: { fastS: 300, slowS: 320 } } },
        ]),
        '2026-12-16',
        workout,
        aId,
      )
      .run();
    await env.DB.prepare('UPDATE plans SET validation = ? WHERE id = ? AND user_id = ?')
      .bind(JSON.stringify({ revision: 'b'.repeat(64) }), plan, aId)
      .run();
    expect(await service.refresh(id, context)).toMatchObject({
      value: {
        workoutComparison: { ...original, basis: 'workout_changed' },
      },
    });
    expect(await a.activities.get(id)).toMatchObject({
      value: {
        matchedWorkoutId: workout,
        metrics: {
          workoutComparison: {
            workout: { planRevision: 'a'.repeat(64), localDate: comparisonDay },
            results: [{ status: 'pass' }],
          },
        },
      },
    });
    await env.DB.prepare('DELETE FROM plans WHERE id = ? AND user_id = ?').bind(plan, aId).run();
    expect(await service.refresh(id, { asOf })).toMatchObject({
      value: {
        workoutComparison: {
          status: 'unmatched',
          reason: 'historical_workout_missing',
          historical: { workout: original.workout, results: original.results },
        },
      },
    });
    expect(await a.activities.get(id)).toMatchObject({ value: { matchedWorkoutId: null } });
  });

  it('giữ liên kết cũ thiếu bản chấm và gỡ liên kết khi cấu trúc JSON hỏng', async () => {
    const { a, aId } = await twoUsers();
    const plan = await seedPlan(aId);
    const workout = await seedWorkout(aId, plan, 0);
    const id = await storedRun(a);
    const service = createAnalysisService(a);
    await env.DB.prepare(
      'UPDATE activities SET matched_workout_id = ? WHERE id = ? AND user_id = ?',
    )
      .bind(workout, id, aId)
      .run();
    expect(await service.refresh(id, { asOf })).toMatchObject({
      value: {
        workoutComparison: { status: 'unmatched', reason: 'historical_basis_missing' },
      },
    });
    expect(await a.activities.get(id)).toMatchObject({ value: { matchedWorkoutId: workout } });
    await env.DB.prepare('UPDATE workouts SET structure = ? WHERE id = ? AND user_id = ?')
      .bind('hỏng JSON', workout, aId)
      .run();
    expect(await service.refresh(id, { asOf })).toMatchObject({
      ok: true,
      value: { workoutComparison: { status: 'unmatched', reason: 'corrupt_candidate' } },
    });
    expect(await a.activities.get(id)).toMatchObject({ value: { matchedWorkoutId: null } });
  });

  it('vẫn ghép buổi E chạy quá giới hạn dừng một giây', async () => {
    const { a, aId } = await twoUsers();
    const plan = await seedPlan(aId);
    const workout = await seedWorkout(aId, plan, 0, { stopLimitS: 2700, durationS: 2700 });
    const id = await storedRun(a);
    const data = fit(comparisonDay, 150);
    const oneSecondOver = { ...data, session: { ...data.session, timerS: 2701, elapsedS: 2701 } };
    expect(
      await createAnalysisService(a).refresh(id, {
        asOf,
        workoutType: easyEvidence,
        fit: oneSecondOver,
      }),
    ).toMatchObject({
      ok: true,
      value: { workoutComparison: { status: 'matched', workout: { id: workout } } },
    });
  });

  it('lưu các chỉ số và không chọn bài khác khi một ứng viên hỏng JSON', async () => {
    const { a, aId } = await twoUsers();
    const plan = await seedPlan(aId);
    await seedWorkout(aId, plan, 0, { segments: '{' });
    await seedWorkout(aId, plan, 1);
    const id = await storedRun(a);
    const result = await createAnalysisService(a).refresh(id, { asOf, workoutType: easyEvidence });
    expect(result).toMatchObject({
      ok: true,
      value: {
        sessionRpe: { inputs: { durationS: 2700.5 } },
        workoutComparison: { status: 'unmatched', reason: 'corrupt_candidate' },
      },
    });
    expect(await a.activities.get(id)).toMatchObject({
      value: { matchedWorkoutId: null, metrics: result.ok && result.value },
    });
  });

  it('gỡ liên kết sang bài người khác mà không trả nội dung bài đó', async () => {
    const { a, aId, bId } = await twoUsers();
    const plan = await seedPlan(bId);
    const workout = await seedWorkout(bId, plan, 0);
    const id = await storedRun(a);
    await env.DB.prepare(
      'UPDATE activities SET matched_workout_id = ? WHERE id = ? AND user_id = ?',
    )
      .bind(workout, id, aId)
      .run();
    const result = await createAnalysisService(a).refresh(id, { asOf, workoutType: easyEvidence });
    expect(result).toMatchObject({
      ok: true,
      value: { workoutComparison: { status: 'unmatched', reason: 'historical_workout_missing' } },
    });
    expect(JSON.stringify(result)).not.toContain(workout);
    expect(JSON.stringify(result)).not.toContain(plan);
    expect(await a.activities.get(id)).toMatchObject({
      value: { matchedWorkoutId: null, metrics: result.ok && result.value },
    });
  });

  it('hai lượt thấy bài còn trống chỉ ghi được một liên kết', async () => {
    const { a, aId } = await twoUsers();
    const plan = await seedPlan(aId);
    const workout = await seedWorkout(aId, plan, 0);
    const first = await storedRun(a, 'first');
    const second = await storedRun(a, 'second');
    let reads = 0;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      release = resolve;
    });
    const service = createAnalysisService({
      ...a,
      workoutComparison: {
        async candidates(activity) {
          const result = await a.workoutComparison.candidates(activity);
          if (++reads === 2) release();
          await ready;
          return result;
        },
      },
    });
    const results = await Promise.all(
      [first, second].map((id) =>
        service.refresh(id, {
          asOf,
          workoutType: easyEvidence,
        }),
      ),
    );
    const comparisons = results.map((result) => {
      if (!result.ok) throw new Error(result.error);
      return result.value.workoutComparison;
    });
    expect(comparisons.filter((comparison) => comparison?.status === 'matched')).toHaveLength(1);
    expect(comparisons.find((comparison) => comparison?.status === 'unmatched')).toMatchObject({
      reason: 'workout_claimed',
    });
    const ids = await Promise.all(
      [first, second].map(async (id) => {
        const row = await a.activities.get(id);
        return row.ok && row.value.matchedWorkoutId;
      }),
    );
    expect(ids).toEqual(expect.arrayContaining([workout, null]));
    expect(reads).toBeGreaterThan(2);
  });
});
