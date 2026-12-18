import { err, LocalDateSchema, ok, type SourceActivity } from '@run-planner/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../lib/log';
import { twoUsers } from '../../testing/repos';
import { INTERVALS_SYNC_SOURCE, type ActivitySource, type HealthSource } from './ports';
import { createScheduledSync } from './scheduled';

const THROUGH = '2026-12-08T00:00:00.000Z';
const NEXT_THROUGH = '2026-12-08T00:30:00.000Z';
const TIME = Date.parse(THROUGH);
const NEXT_TIME = Date.parse(NEXT_THROUGH);
const DAY = LocalDateSchema.parse('2026-12-07');
const activity: SourceActivity = {
  sourceActivityId: 'fixture-activity',
  startAt: '2026-12-07T10:00:00.000Z',
  localDate: DAY,
  sport: 'Run',
  name: 'Chạy nhẹ',
  durationS: 1_800,
  distanceM: 5_000,
  elevationGainM: null,
  avgHr: null,
  maxHr: null,
  hasOriginalFit: true,
};
const day = { localDate: DAY, restingHr: 49, hrvMs: 46, sleepDurationS: 27_000, sleepScore: null };
const MAX_FIT_BYTES = 10 * 1024 * 1024;

function fitDownload(bytes: number[] = [1, 2, 3]) {
  return { body: new Blob([new Uint8Array(bytes)]).stream(), contentLength: null };
}

function signal() {
  let notify!: () => void;
  const wait = new Promise<void>((resolve) => {
    notify = resolve;
  });
  return { wait, notify };
}

async function setup() {
  const { repos, a: store, b: otherStore, aId: userId, bId: otherId } = await twoUsers();
  const objects = new Map<string, Uint8Array>();
  const lines: string[] = [];
  const activities = {
    listActivities: vi.fn<ActivitySource['listActivities']>().mockResolvedValue({
      ok: true,
      value: { items: [activity], nextCursor: null },
    }),
    downloadFit: vi
      .fn<ActivitySource['downloadFit']>()
      .mockImplementation(() => Promise.resolve(ok(fitDownload()))),
  };
  const health = {
    listHealth: vi
      .fn<HealthSource['listHealth']>()
      .mockResolvedValue(ok({ items: [day], nextCursor: null })),
  };
  const blobs = {
    putIfAbsent: vi.fn((key: string, bytes: Uint8Array) => {
      if (!objects.has(key)) objects.set(key, bytes);
      return Promise.resolve();
    }),
  };
  const log = createLogger('fixture-run', (line) => lines.push(line));
  const stores = { forUser: vi.fn((id: string) => repos.forUser(id)) };
  const deps = { userId, stores, activities, health, blobs, log };
  return { deps, store, objects, lines, otherStore, otherId, run: createScheduledSync(deps) };
}

describe('handler đồng bộ theo lịch với D1 local', () => {
  it('dựng đường chạy từ FIT vừa tải và lưu kèm buổi chạy (T67)', async () => {
    const { deps, store } = await setup();
    const route = {
      points: [
        [10.1, 106.1, 200, 70],
        [10.2, 106.2, 400, 140],
      ] as [number, number, number, number][],
    };
    const routeFromFit = vi.fn(() => route);
    expect(await createScheduledSync({ ...deps, routeFromFit })(TIME)).toEqual(ok(undefined));
    expect(routeFromFit).toHaveBeenCalledOnce();
    const listed = await store.activities.listRecent(undefined, 5);
    expect(listed.ok && listed.value.map((a) => a.route)).toEqual([route]);
  });

  it('lưu mã lỗi khi lượt hỏng, xoá khi lượt sau thành công (T62)', async () => {
    const { deps, store, run, otherStore } = await setup();
    deps.health.listHealth.mockResolvedValueOnce(err('unauthorized'));
    expect(await run(TIME)).toEqual(err('unauthorized'));
    expect(await store.syncState.lastError(INTERVALS_SYNC_SOURCE)).toEqual({
      code: 'unauthorized',
      failedAt: THROUGH,
    });
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
    expect(await otherStore.syncState.lastError(INTERVALS_SYNC_SOURCE)).toBeNull();

    expect(await run(NEXT_TIME)).toEqual(ok(undefined));
    expect(await store.syncState.lastError(INTERVALS_SYNC_SOURCE)).toBeNull();
    expect((await store.syncState.get(INTERVALS_SYNC_SOURCE))?.lastSyncedAt).toBe(NEXT_THROUGH);
  });

  it('lấy 12 tuần lần đầu, lặp lại vẫn chỉ có một activity và một file', async () => {
    const { deps, store, run, objects, otherStore, otherId } = await setup();
    expect(await run(TIME)).toEqual(ok(undefined));
    expect(await run(NEXT_TIME)).toEqual(ok(undefined));
    expect(deps.activities.listActivities).toHaveBeenNthCalledWith(
      1,
      { from: '2026-09-15T00:00:00.000Z', through: THROUGH, lastSyncedAt: null },
      null,
    );
    expect(deps.activities.listActivities).toHaveBeenNthCalledWith(
      2,
      { from: THROUGH, through: NEXT_THROUGH, lastSyncedAt: THROUGH },
      null,
    );
    const key = `fit/${deps.userId}/intervals_icu/fixture-activity.fit`;
    expect(await store.activities.listBetween(DAY, DAY)).toEqual(
      ok([
        expect.objectContaining({ fitObjectKey: key, sourceActivityId: activity.sourceActivityId }),
      ]),
    );
    expect([...objects.keys()]).toEqual([key]);
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toEqual({
      source: INTERVALS_SYNC_SOURCE,
      lastSyncedAt: NEXT_THROUGH,
      cursor: null,
    });
    expect(await otherStore.activities.listBetween(DAY, DAY)).toEqual(ok([]));
    expect(await otherStore.healthDaily.listBetween(DAY, DAY)).toEqual(ok([]));
    expect(await otherStore.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
    expect(await createScheduledSync({ ...deps, userId: otherId })(TIME)).toEqual(ok(undefined));
    expect(deps.stores.forUser).toHaveBeenLastCalledWith(otherId);
    expect([...objects.keys()]).toEqual([key, `fit/${otherId}/intervals_icu/fixture-activity.fit`]);
    expect(await otherStore.activities.listBetween(DAY, DAY)).toEqual(
      ok([
        expect.objectContaining({
          fitObjectKey: `fit/${otherId}/intervals_icu/fixture-activity.fit`,
        }),
      ]),
    );
  });

  it('giữ mốc mới và giá trị wellness khi một lượt cũ kết thúc trễ', async () => {
    const { deps, store, objects, run } = await setup();
    const blocked = signal();
    const reached = signal();
    deps.health.listHealth.mockImplementation(async (window) => {
      if (window.through === THROUGH) {
        reached.notify();
        await blocked.wait;
        return ok({ items: [{ ...day, hrvMs: 20 }], nextCursor: null });
      }
      return ok({ items: [{ ...day, sleepDurationS: null }], nextCursor: null });
    });
    const older = run(TIME);
    await reached.wait;
    try {
      expect(await run(NEXT_TIME)).toEqual(ok(undefined));
    } finally {
      blocked.notify();
    }
    expect(await older).toEqual(ok(undefined));
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toMatchObject({
      lastSyncedAt: NEXT_THROUGH,
    });
    expect(await store.healthDaily.listBetween(DAY, DAY)).toEqual(
      ok([
        expect.objectContaining({
          hrvMs: day.hrvMs,
          sleepDurationS: day.sleepDurationS,
          updatedAt: NEXT_THROUGH,
        }),
      ]),
    );
    expect(await store.activities.listBetween(DAY, DAY)).toEqual(
      ok([expect.objectContaining({ sourceActivityId: activity.sourceActivityId })]),
    );
    expect(objects.size).toBe(1);
  });

  it('giữ dòng wellness nhập tay và bỏ qua ngày không có số đo', async () => {
    const { deps, store, run } = await setup();
    const manual = { ...day, source: 'manual' as const, restingHr: 51 };
    await store.healthDaily.upsert(manual);
    const emptyDay = LocalDateSchema.parse('2026-12-06');
    deps.health.listHealth.mockResolvedValueOnce(
      ok({
        items: [
          day,
          {
            localDate: emptyDay,
            restingHr: null,
            hrvMs: null,
            sleepDurationS: null,
            sleepScore: null,
          },
        ],
        nextCursor: null,
      }),
    );
    expect(await run(TIME)).toEqual(ok(undefined));
    expect(await store.healthDaily.listBetween(emptyDay, DAY)).toEqual(
      ok([{ ...manual, vo2max: null, updatedAt: THROUGH }]),
    );
  });

  it('đọc đủ trang của hai nguồn và giữ FIT, vòng đã xử lý cùng giá trị wellness còn hiệu lực', async () => {
    const { deps, store, run } = await setup();
    expect(await run(TIME)).toEqual(ok(undefined));
    const laps = [
      { lapIndex: 0, durationS: 300, distanceM: 1_000, avgHr: 140, maxHr: 155, avgCadence: null },
    ];
    await store.activities.upsert({
      ...activity,
      source: 'garmin',
      laps,
      metrics: null,
      metricsVersion: null,
      shoeId: null,
      fitObjectKey: 'fit/da-luu.fit',
    });
    deps.activities.listActivities
      .mockResolvedValueOnce(ok({ items: [activity], nextCursor: 'p2' }))
      .mockResolvedValueOnce(
        ok({ items: [{ ...activity, hasOriginalFit: false }], nextCursor: null }),
      );
    deps.health.listHealth
      .mockResolvedValueOnce(ok({ items: [], nextCursor: 'h2' }))
      .mockResolvedValueOnce(
        ok({ items: [{ ...day, hrvMs: null, restingHr: 50 }], nextCursor: null }),
      );
    expect(await run(NEXT_TIME)).toEqual(ok(undefined));
    expect(deps.activities.listActivities).toHaveBeenLastCalledWith(expect.anything(), 'p2');
    expect(deps.health.listHealth).toHaveBeenLastCalledWith(expect.anything(), 'h2');
    expect(deps.activities.downloadFit).toHaveBeenCalledTimes(1);
    const records = await store.activities.listBetween(DAY, DAY);
    if (!records.ok || records.value.length !== 1) throw new Error('Thiếu bản ghi hoạt động');
    expect(await store.activities.get(records.value[0]!.id)).toEqual(
      ok(expect.objectContaining({ fitObjectKey: 'fit/da-luu.fit', laps })),
    );
    expect(await store.healthDaily.listBetween(DAY, DAY)).toEqual(
      ok([expect.objectContaining({ ...day, restingHr: 50, updatedAt: NEXT_THROUGH })]),
    );
  });

  it('tải lại FIT sau lỗi D1, giữ byte đã lưu và chỉ ghi mốc sau retry', async () => {
    const { deps, store, lines, objects, run } = await setup();
    const failure = vi
      .spyOn(store.activities, 'importFromSync')
      .mockRejectedValueOnce(new Error('Nội dung phải được che'));
    deps.stores.forUser.mockReturnValueOnce(store);
    expect(await run(TIME)).toEqual(err('internal'));
    expect(objects.size).toBe(1);
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({
      level: 'warn',
      event: 'sync_failed',
      source: 'intervals_icu',
      code: 'internal',
      requestId: 'fixture-run',
    });
    failure.mockRestore();
    deps.activities.downloadFit.mockResolvedValueOnce(ok(fitDownload([4, 5, 6])));
    expect(await run(TIME)).toEqual(ok(undefined));
    expect(deps.activities.downloadFit).toHaveBeenCalledTimes(2);
    expect([...objects.values()]).toEqual([new Uint8Array([1, 2, 3])]);
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toMatchObject({
      lastSyncedAt: THROUGH,
    });
  });

  it.each(['unauthorized', 'network'] as const)('ghi mã lỗi %s và giữ mốc cũ', async (code) => {
    const { deps, store, run, lines } = await setup();
    expect(await run(TIME)).toEqual(ok(undefined));
    deps.health.listHealth.mockResolvedValueOnce(err(code));
    expect(await run(NEXT_TIME)).toEqual(err(code));
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toMatchObject({
      lastSyncedAt: THROUGH,
    });
    expect(lines.map((line): unknown => JSON.parse(line))).toEqual([
      {
        level: 'warn',
        event: 'sync_failed',
        source: 'intervals_icu',
        code,
        requestId: 'fixture-run',
      },
    ]);
  });

  it('dừng khi con trỏ lặp hoặc số trang vượt giới hạn, giữ nguyên mốc', async () => {
    const { deps, store, run } = await setup();
    const list = deps.activities.listActivities;
    list.mockResolvedValue(ok({ items: [], nextCursor: 'lap-lai' }));
    expect(await run(TIME)).toEqual(err('invalid_response'));
    expect(list).toHaveBeenCalledTimes(2);
    let page = 0;
    list.mockImplementation(() => Promise.resolve(ok({ items: [], nextCursor: String(++page) })));
    expect(await run(TIME)).toEqual(err('pagination_limit'));
    expect(page).toBe(32);
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
  });

  it('hủy stream quá cỡ, vẫn nhập activity thiếu FIT và tiếp tục wellness cùng mốc', async () => {
    const { deps, store, run, objects, lines } = await setup();
    const cancel = vi.fn();
    const chunk = new Uint8Array(MAX_FIT_BYTES / 2);
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
      controller.enqueue(chunk);
    });
    const body = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });
    deps.activities.downloadFit
      .mockResolvedValueOnce(ok({ body, contentLength: null }))
      .mockResolvedValueOnce(err('invalid_response'));
    const nextActivity = { ...activity, sourceActivityId: 'bad-fit' };
    const goodActivity = { ...activity, sourceActivityId: 'good-fit' };
    deps.activities.listActivities.mockResolvedValueOnce(
      ok({ items: [activity, nextActivity, goodActivity], nextCursor: null }),
    );

    expect(await run(TIME)).toEqual(ok(undefined));
    expect(pull).toHaveBeenCalledTimes(3);
    expect(cancel).toHaveBeenCalledOnce();
    const goodKey = `fit/${deps.userId}/intervals_icu/good-fit.fit`;
    expect([...objects.keys()]).toEqual([goodKey]);
    expect(await store.activities.listBetween(DAY, DAY)).toEqual(
      ok(
        expect.arrayContaining([
          expect.objectContaining({
            sourceActivityId: activity.sourceActivityId,
            fitObjectKey: null,
          }),
          expect.objectContaining({ sourceActivityId: 'bad-fit', fitObjectKey: null }),
          expect.objectContaining({ sourceActivityId: 'good-fit', fitObjectKey: goodKey }),
        ]),
      ),
    );
    expect(await store.healthDaily.listBetween(DAY, DAY)).toEqual(
      ok([expect.objectContaining(day)]),
    );
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toMatchObject({
      lastSyncedAt: THROUGH,
    });
    expect(lines.map((line): unknown => JSON.parse(line))).toEqual(
      ['fit_too_large', 'invalid_response'].map((code) => ({
        level: 'warn',
        event: 'sync_activity_failed',
        source: INTERVALS_SYNC_SOURCE,
        code,
        requestId: 'fixture-run',
      })),
    );
  });

  it.each(['unauthorized', 'rate_limited', 'network'] as const)(
    'dừng lượt khi tải FIT lỗi toàn nguồn %s',
    async (code) => {
      const { deps, store, run } = await setup();
      deps.activities.downloadFit.mockResolvedValueOnce(err(code));
      expect(await run(TIME)).toEqual(err(code));
      expect(deps.health.listHealth).not.toHaveBeenCalled();
      expect(await store.activities.listBetween(DAY, DAY)).toEqual(ok([]));
      expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
    },
  );

  it('bỏ activity sai chuẩn và không lấy nhãn nguồn hay khoá FIT từ payload', async () => {
    const { deps, store, run, lines } = await setup();
    const withExtraFields = { ...activity, source: 'manual', fitObjectKey: 'fit/khac.fit' };
    deps.activities.listActivities.mockResolvedValueOnce(
      ok({
        items: [
          { ...activity, sourceActivityId: '' },
          { ...activity, sourceActivityId: 'a'.repeat(65) },
          { ...activity, sourceActivityId: 'negative-distance', distanceM: -1 },
          withExtraFields,
        ],
        nextCursor: null,
      }),
    );
    expect(await run(TIME)).toEqual(ok(undefined));
    expect(deps.activities.downloadFit).toHaveBeenCalledExactlyOnceWith(activity.sourceActivityId);
    expect(await store.activities.listBetween(DAY, DAY)).toEqual(
      ok([
        expect.objectContaining({
          source: 'garmin',
          fitObjectKey: `fit/${deps.userId}/intervals_icu/fixture-activity.fit`,
        }),
      ]),
    );
    expect(lines).toHaveLength(3);
  });

  it('từ chối wellness sai chuẩn và giữ mốc để thử lại', async () => {
    const { deps, store, run } = await setup();
    deps.health.listHealth.mockResolvedValueOnce(
      ok({ items: [{ ...day, restingHr: -1 }], nextCursor: null }),
    );
    expect(await run(TIME)).toEqual(err('invalid_response'));
    expect(await store.healthDaily.listBetween(DAY, DAY)).toEqual(ok([]));
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
  });

  it('từ chối con trỏ rỗng trước khi ghi activity', async () => {
    const { deps, store, run } = await setup();
    deps.activities.listActivities.mockResolvedValueOnce(ok({ items: [activity], nextCursor: '' }));
    expect(await run(TIME)).toEqual(err('invalid_response'));
    expect(await store.activities.listBetween(DAY, DAY)).toEqual(ok([]));
    expect(await store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
  });

  it('báo lỗi nếu mốc D1 hỏng trước khi so sánh hoặc hỏi nguồn', async () => {
    const { deps, store, run, lines } = await setup();
    await store.syncState.advance(INTERVALS_SYNC_SOURCE, 'moc-hong');
    expect(await run(TIME)).toEqual(err('internal'));
    expect(deps.activities.listActivities).not.toHaveBeenCalled();
    expect(lines.map((line): unknown => JSON.parse(line))).toEqual([
      {
        level: 'warn',
        event: 'sync_failed',
        source: INTERVALS_SYNC_SOURCE,
        code: 'internal',
        requestId: 'fixture-run',
      },
    ]);
  });
});
