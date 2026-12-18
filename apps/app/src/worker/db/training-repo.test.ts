import { LocalDateSchema, type NewActivity } from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { twoUsers } from '../testing/repos';

const d = (s: string) => LocalDateSchema.parse(s);

const run = (over: Partial<NewActivity> = {}): NewActivity => ({
  source: 'garmin',
  sourceActivityId: 'g-1',
  startAt: '2026-12-07T23:30:00.000Z',
  localDate: d('2026-12-08'),
  sport: 'running',
  name: 'Chạy sáng',
  durationS: 3021.6,
  distanceM: 10000.4,
  elevationGainM: 12.5,
  avgHr: 152,
  maxHr: 171,
  fitObjectKey: null,
  shoeId: null,
  metrics: null,
  metricsVersion: null,
  laps: [
    { lapIndex: 1, durationS: 301.2, distanceM: 1000, avgHr: 150, maxHr: 160, avgCadence: 172 },
    { lapIndex: 0, durationS: 299.8, distanceM: 1000, avgHr: 148, maxHr: 158, avgCadence: 170 },
  ],
  ...over,
});

describe('activities + laps', () => {
  it('thêm, đọc lại đúng số thực (mét, giây) và vòng theo thứ tự', async () => {
    const { a } = await twoUsers();
    const r = await a.activities.upsert(run());
    if (!r.ok) throw new Error(r.error);
    expect(r.value.distanceM).toBe(10000.4);
    expect(r.value.durationS).toBe(3021.6);
    expect(r.value.laps.map((l) => l.lapIndex)).toEqual([0, 1]);
    expect(await a.activities.get(r.value.id)).toEqual(r);
  });

  it('đồng bộ lại cùng buổi: cập nhật, không nhân đôi, vòng thay toàn bộ', async () => {
    const { a } = await twoUsers();
    const first = await a.activities.upsert(run());
    const again = await a.activities.upsert(
      run({ name: 'Đã sửa', metrics: { efficiency: 1.02 }, metricsVersion: 1, laps: [] }),
    );
    if (!first.ok || !again.ok) throw new Error('upsert lỗi');
    expect(again.value.id).toBe(first.value.id);
    expect(again.value.createdAt).toBe(first.value.createdAt);
    expect(again.value.name).toBe('Đã sửa');
    expect(again.value.metrics).toEqual({ efficiency: 1.02 });
    expect(again.value.laps).toEqual([]);
    const list = await a.activities.listBetween(d('2026-12-01'), d('2026-12-31'));
    expect(list.ok && list.value).toHaveLength(1);
  });

  it('đồng bộ lại với shoeId/metrics null thì giữ giày và chỉ số app đã gán', async () => {
    const { a, aId, bId } = await twoUsers();
    await env.DB.prepare(
      "INSERT INTO shoes (id, user_id, name, created_at) VALUES ('shoe-a', ?, 'Pegasus', '2026-12-08T00:00:00.000Z')",
    )
      .bind(aId)
      .run();
    await a.activities.upsert(
      run({
        sourceActivityId: 'g-keep',
        shoeId: 'shoe-a',
        metrics: { ef: 1.1 },
        metricsVersion: 2,
      }),
    );
    const resync = await a.activities.upsert(run({ sourceActivityId: 'g-keep', name: 'Garmin' }));
    if (!resync.ok) throw new Error(resync.error);
    expect(resync.value.name).toBe('Garmin');
    expect(resync.value.shoeId).toBe('shoe-a');
    expect(resync.value.metrics).toEqual({ ef: 1.1 });
    expect(resync.value.metricsVersion).toBe(2);
  });

  it('gắn giày của người khác thì not_found (FK ghép theo user)', async () => {
    const { a, bId } = await twoUsers();
    await env.DB.prepare(
      "INSERT INTO shoes (id, user_id, name, created_at) VALUES ('shoe-b', ?, 'Của B', '2026-12-08T00:00:00.000Z')",
    )
      .bind(bId)
      .run();
    expect(await a.activities.upsert(run({ sourceActivityId: 'g-x', shoeId: 'shoe-b' }))).toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('marathon chia vòng 1 km (43 vòng, vượt một câu INSERT của D1) vẫn lưu đủ', async () => {
    const { a } = await twoUsers();
    const laps = Array.from({ length: 43 }, (_, i) => ({
      lapIndex: i,
      durationS: 300 + i,
      distanceM: i === 42 ? 195 : 1000,
      avgHr: 150,
      maxHr: 160,
      avgCadence: 172,
    }));
    const r = await a.activities.upsert(run({ sourceActivityId: 'g-marathon', laps }));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.laps).toHaveLength(43);
    expect(r.value.laps.at(-1)?.distanceM).toBe(195);
  });

  it('hai lần đồng bộ cùng lúc không nhân đôi và không ném lỗi', async () => {
    const { a } = await twoUsers();
    const [x, y] = await Promise.all([
      a.activities.upsert(run({ sourceActivityId: 'g-race' })),
      a.activities.upsert(run({ sourceActivityId: 'g-race', name: 'lần 2' })),
    ]);
    if (!x.ok || !y.ok) throw new Error('upsert lỗi');
    expect(x.value.id).toBe(y.value.id);
    const list = await a.activities.listBetween(d('2026-12-08'), d('2026-12-08'));
    expect(list.ok && list.value).toHaveLength(1);
  });

  it('liệt kê theo khoảng ngày, gồm hai đầu', async () => {
    const { a } = await twoUsers();
    for (const [id, date] of [
      ['x1', '2026-11-30'],
      ['x2', '2026-12-01'],
      ['x3', '2026-12-07'],
      ['x4', '2026-12-08'],
    ] as const) {
      await a.activities.upsert(
        run({ sourceActivityId: id, localDate: d(date), startAt: `${date}T00:00:00.000Z` }),
      );
    }
    const list = await a.activities.listBetween(d('2026-12-01'), d('2026-12-07'));
    expect(list.ok && list.value.map((x) => x.sourceActivityId)).toEqual(['x2', 'x3']);
    expect(list.ok && list.value.every((x) => !('laps' in x))).toBe(true);
  });

  it('xoá buổi chạy xoá dây chuyền vòng', async () => {
    const { a } = await twoUsers();
    const r = await a.activities.upsert(run({ sourceActivityId: 'g-del' }));
    if (!r.ok) throw new Error(r.error);
    expect(await a.activities.remove(r.value.id)).toEqual({ ok: true, value: undefined });
    const { results } = await env.DB.prepare('SELECT count(*) AS n FROM laps WHERE activity_id = ?')
      .bind(r.value.id)
      .all<{ n: number }>();
    expect(results[0]?.n).toBe(0);
    expect(await a.activities.get(r.value.id)).toEqual({ ok: false, error: 'not_found' });
  });

  it('cô lập: B không đọc, không liệt kê, không xoá được buổi của A; cùng mã nguồn không đè nhau', async () => {
    const { a, b } = await twoUsers();
    const r = await a.activities.upsert(run({ sourceActivityId: 'g-iso' }));
    if (!r.ok) throw new Error(r.error);
    expect(await b.activities.get(r.value.id)).toEqual({ ok: false, error: 'not_found' });
    expect(await b.activities.remove(r.value.id)).toEqual({ ok: false, error: 'not_found' });
    expect(await b.activities.listBetween(d('2026-01-01'), d('2026-12-31'))).toEqual({
      ok: true,
      value: [],
    });

    const mine = await b.activities.upsert(run({ sourceActivityId: 'g-iso', name: 'của B' }));
    expect(mine.ok && mine.value.id).not.toBe(r.value.id);
    const stillA = await a.activities.get(r.value.id);
    expect(stillA.ok && stillA.value.name).toBe('Chạy sáng');
  });

  it('CHECK: quãng đường âm bị từ chối', async () => {
    const { a } = await twoUsers();
    await expect(
      a.activities.upsert(run({ sourceActivityId: 'neg', distanceM: -1 })),
    ).rejects.toThrow();
  });

  it('metrics hỏng trong DB thì báo corrupt_row', async () => {
    const { a } = await twoUsers();
    const r = await a.activities.upsert(run({ sourceActivityId: 'g-corrupt' }));
    if (!r.ok) throw new Error(r.error);
    await env.DB.prepare("UPDATE activities SET metrics = '[1,' WHERE id = ?")
      .bind(r.value.id)
      .run();
    expect(await a.activities.get(r.value.id)).toEqual({ ok: false, error: 'corrupt_row' });
  });

  it('importFromSync chỉ bổ sung FIT còn thiếu, giữ tên, nhịp tim và vòng đã lưu', async () => {
    const { a } = await twoUsers();
    const initial = run({ source: 'garmin' });
    const stored = await a.activities.upsert(initial);
    if (!stored.ok) throw new Error(stored.error);
    const { shoeId, laps, metrics, metricsVersion, ...summary } = stored.value;
    const fitObjectKey = 'fit/fixture-g-1.fit';
    const imported = { ...summary, source: 'garmin' as const, name: 'Tên từ nguồn', avgHr: 181 };
    const { id, createdAt, ...next } = imported;
    await a.activities.importFromSync({ ...next, fitObjectKey });
    await a.activities.importFromSync({ ...next, fitObjectKey: 'fit/fixture-moi.fit' });
    expect(await a.activities.get(id)).toEqual({
      ok: true,
      value: {
        ...initial,
        id,
        createdAt,
        fitObjectKey,
        laps,
        metrics,
        metricsVersion,
        shoeId,
        matchedWorkoutId: null,
      },
    });
  });
});

describe('activities · đường chạy (T67)', () => {
  const route = {
    points: [
      [10.1, 106.1, 200, 70],
      [10.2, 106.2, 400, 140],
    ] as [number, number, number, number][],
  };

  it('lưu khi nhập, chỉ chủ sở hữu đọc/xoá được, đã xoá thì đồng bộ lại không ghi lại', async () => {
    const { a, b } = await twoUsers();
    const stored = await a.activities.upsert(run({ source: 'garmin' }));
    if (!stored.ok) throw new Error(stored.error);
    const { id } = stored.value;
    const s = stored.value;
    const next = {
      source: 'garmin' as const,
      sourceActivityId: s.sourceActivityId,
      startAt: s.startAt,
      localDate: s.localDate,
      sport: s.sport,
      name: s.name,
      durationS: s.durationS,
      distanceM: s.distanceM,
      elevationGainM: s.elevationGainM,
      avgHr: s.avgHr,
      maxHr: s.maxHr,
      fitObjectKey: null,
    };
    await a.activities.importFromSync({ ...next, route });
    expect(await a.activities.getRoute(id)).toEqual({ ok: true, value: route });
    expect(await b.activities.getRoute(id)).toEqual({ ok: false, error: 'not_found' });
    expect(await b.activities.deleteRoute(id)).toEqual({ ok: false, error: 'not_found' });
    expect(await a.activities.deleteRoute(id)).toEqual({ ok: true, value: undefined });
    await a.activities.importFromSync({ ...next, route });
    expect(await a.activities.getRoute(id)).toEqual({ ok: true, value: null });
  });

  it('listRecent: mới nhất trước, phân trang theo giờ bắt đầu, chỉ của người dùng', async () => {
    const { a, b } = await twoUsers();
    for (const [i, startAt] of [
      '2026-12-01T00:00:00.000Z',
      '2026-12-03T00:00:00.000Z',
      '2026-12-02T00:00:00.000Z',
    ].entries()) {
      const r = await a.activities.upsert(run({ sourceActivityId: `r-${i}`, startAt }));
      if (!r.ok) throw new Error(r.error);
    }
    const first = await a.activities.listRecent(undefined, 2);
    if (!first.ok) throw new Error(first.error);
    expect(first.value.map(({ startAt }) => startAt)).toEqual([
      '2026-12-03T00:00:00.000Z',
      '2026-12-02T00:00:00.000Z',
    ]);
    expect(first.value[0]?.route).toBeNull();
    const rest = await a.activities.listRecent('2026-12-02T00:00:00.000Z', 2);
    expect(rest.ok && rest.value.map(({ startAt }) => startAt)).toEqual([
      '2026-12-01T00:00:00.000Z',
    ]);
    expect(await b.activities.listRecent(undefined, 10)).toEqual({ ok: true, value: [] });
  });

  it('listRecent: kèm RPE check-in mới nhất của từng buổi, chưa chấm thì null (T70)', async () => {
    const { a, aId, bId } = await twoUsers();
    const rated = await a.activities.upsert(
      run({ sourceActivityId: 'rated', startAt: '2026-12-02T00:00:00.000Z' }),
    );
    const plain = await a.activities.upsert(
      run({ sourceActivityId: 'plain', startAt: '2026-12-01T00:00:00.000Z' }),
    );
    if (!rated.ok || !plain.ok) throw new Error('upsert');
    const insert = env.DB.prepare(
      'INSERT INTO checkins (id, user_id, activity_id, rpe, pain, client_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    await env.DB.batch([
      insert.bind('c1', aId, rated.value.id, 9, '[]', 'k1', '2026-12-02T01:00:00.000Z'),
      insert.bind('c2', aId, rated.value.id, 7, '[]', 'k2', '2026-12-02T02:00:00.000Z'),
    ]);
    // Người khác không ghi được check-in vào buổi của A (FK ghép theo user), nên RPE không lộ.
    await expect(
      insert.bind('c3', bId, plain.value.id, 3, '[]', 'k3', '2026-12-03T00:00:00.000Z').run(),
    ).rejects.toThrow(/FOREIGN KEY/);
    const list = await a.activities.listRecent(undefined, 5);
    if (!list.ok) throw new Error(list.error);
    expect(list.value.map(({ rpe }) => rpe)).toEqual([7, null]);
  });
});

describe('profile_items', () => {
  it('upsert theo khoá, đọc lại giá trị JSON, xoá', async () => {
    const { a, deps } = await twoUsers();
    await a.profile.upsert({ key: 'hr_max', value: { bpm: 190 }, source: 'garmin' });
    deps.tick(1000);
    const updated = await a.profile.upsert({ key: 'hr_max', value: { bpm: 192 }, source: 'user' });
    expect(await a.profile.get('hr_max')).toEqual({ ok: true, value: updated });
    expect(updated.recordedAt).toBe('2026-12-08T00:00:01.000Z');
    expect(await a.profile.remove('hr_max')).toEqual({ ok: true, value: undefined });
    expect(await a.profile.get('hr_max')).toEqual({ ok: true, value: null });
  });

  it('cô lập: cùng khoá, mỗi người một giá trị; B không xoá được của A', async () => {
    const { a, b } = await twoUsers();
    await a.profile.upsert({ key: 'race', value: { distanceM: 21097.5 }, source: 'user' });
    await b.profile.upsert({ key: 'race', value: { distanceM: 5000 }, source: 'user' });
    const av = await a.profile.get('race');
    expect(av.ok && av.value?.value).toEqual({ distanceM: 21097.5 });
    await b.profile.remove('race');
    expect((await a.profile.get('race')).ok).toBe(true);
    expect(await b.profile.remove('race')).toEqual({ ok: false, error: 'not_found' });
  });
});

describe('health_daily', () => {
  it('upsert theo ngày và liệt kê theo khoảng; cô lập giữa người dùng', async () => {
    const { a, b } = await twoUsers();
    const day = {
      localDate: d('2026-12-08'),
      restingHr: 48,
      hrvMs: 62,
      sleepDurationS: 25_200.5,
      sleepScore: 81,
      source: 'garmin',
    } as const;
    await a.healthDaily.upsert(day);
    await a.healthDaily.upsert({ ...day, restingHr: 47 });
    await a.healthDaily.upsert({ ...day, localDate: d('2026-12-09') });
    const list = await a.healthDaily.listBetween(d('2026-12-08'), d('2026-12-08'));
    expect(list.ok && list.value.map((x) => [x.localDate, x.restingHr, x.sleepDurationS])).toEqual([
      ['2026-12-08', 47, 25_200.5],
    ]);
    expect(await b.healthDaily.listBetween(d('2026-01-01'), d('2026-12-31'))).toEqual({
      ok: true,
      value: [],
    });
  });

  it('mergeFromSync cập nhật số có mặt, lượt cũ chỉ bổ sung ô trống', async () => {
    const { a } = await twoUsers();
    const day = {
      localDate: d('2026-12-08'),
      restingHr: 51,
      hrvMs: 52,
      sleepDurationS: null,
      sleepScore: null,
    };
    const latest = '2026-12-08T00:30:00.000Z';
    await a.healthDaily.mergeFromSync(day, '2026-12-08T00:05:00.000Z');
    await a.healthDaily.mergeFromSync({ ...day, restingHr: null, hrvMs: 54 }, latest);
    await a.healthDaily.mergeFromSync(
      { ...day, restingHr: 49, sleepDurationS: 27_000, vo2max: 52.5 },
      '2026-12-08T00:15:00.000Z',
    );
    expect(await a.healthDaily.listBetween(day.localDate, day.localDate)).toEqual({
      ok: true,
      value: [
        {
          ...day,
          hrvMs: 54,
          sleepDurationS: 27_000,
          vo2max: 52.5,
          source: 'garmin',
          updatedAt: latest,
        },
      ],
    });
  });
});

describe('sync_state', () => {
  it('ghi và cập nhật mốc đồng bộ theo nguồn; cô lập giữa người dùng', async () => {
    const { a, b, deps } = await twoUsers();
    expect(await a.syncState.get('garmin')).toBeNull();
    await a.syncState.set('garmin', 'page-1');
    deps.tick(60_000);
    await a.syncState.set('garmin', null);
    expect(await a.syncState.get('garmin')).toEqual({
      source: 'garmin',
      lastSyncedAt: '2026-12-08T00:01:00.000Z',
      cursor: null,
    });
    expect(await b.syncState.get('garmin')).toBeNull();
  });

  it('advance không lùi mốc nếu lượt cũ kết thúc sau lượt mới', async () => {
    const { a, b } = await twoUsers();
    const latest = '2026-12-08T00:30:00.000Z';
    await a.syncState.advance('intervals_icu', '2026-12-08T00:00:00.000Z');
    await a.syncState.advance('intervals_icu', latest);
    await a.syncState.advance('intervals_icu', '2026-12-08T00:15:00.000Z');
    expect(await a.syncState.get('intervals_icu')).toEqual({
      source: 'intervals_icu',
      lastSyncedAt: latest,
      cursor: null,
    });
    expect(await b.syncState.get('intervals_icu')).toBeNull();
  });
});
