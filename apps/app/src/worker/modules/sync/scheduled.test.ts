import { err, LocalDateSchema, ok } from '@run-planner/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../lib/log';
import { twoUsers } from '../../testing/repos';
import type { ActivitySource, HealthSource, SourceActivity } from './ports';
import { createScheduledSync, INTERVALS_SYNC_SOURCE } from './scheduled';

const THROUGH = '2026-12-08T00:00:00.000Z';
const NEXT_THROUGH = '2026-12-08T00:30:00.000Z';
const TIME = Date.parse(THROUGH);
const NEXT_TIME = Date.parse(NEXT_THROUGH);
const DAY = LocalDateSchema.parse('2026-12-07');
const activity: SourceActivity = {
  source: 'garmin',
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

function signal() {
  let notify!: () => void;
  const wait = new Promise<void>((resolve) => {
    notify = resolve;
  });
  return { wait, notify };
}

async function setup() {
  const { a: store, b: otherStore, aId: userId, bId: otherId } = await twoUsers();
  const objects = new Map<string, Uint8Array>();
  const lines: string[] = [];
  const activities = {
    listActivities: vi.fn<ActivitySource['listActivities']>().mockResolvedValue({
      ok: true,
      value: { items: [activity], nextCursor: null },
    }),
    downloadFit: vi
      .fn<ActivitySource['downloadFit']>()
      .mockResolvedValue(ok(new Uint8Array([1, 2, 3]))),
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
  const deps = { userId, store, activities, health, blobs, log };
  return { deps, objects, lines, otherStore, otherId, run: createScheduledSync(deps) };
}

describe('handler đồng bộ theo lịch với D1 local', () => {
  it('lấy 12 tuần lần đầu, lặp lại vẫn chỉ có một activity và một file', async () => {
    const { deps, run, objects, otherStore, otherId } = await setup();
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
    expect(await deps.store.activities.listBetween(DAY, DAY)).toEqual(
      ok([
        expect.objectContaining({ fitObjectKey: key, sourceActivityId: activity.sourceActivityId }),
      ]),
    );
    expect([...objects.keys()]).toEqual([key]);
    expect(await deps.store.syncState.get(INTERVALS_SYNC_SOURCE)).toEqual({
      source: INTERVALS_SYNC_SOURCE,
      lastSyncedAt: NEXT_THROUGH,
      cursor: null,
    });
    expect(await otherStore.activities.listBetween(DAY, DAY)).toEqual(ok([]));
    expect(await otherStore.healthDaily.listBetween(DAY, DAY)).toEqual(ok([]));
    expect(await otherStore.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
    expect(
      await createScheduledSync({ ...deps, userId: otherId, store: otherStore })(TIME),
    ).toEqual(ok(undefined));
    expect([...objects.keys()]).toEqual([key, `fit/${otherId}/intervals_icu/fixture-activity.fit`]);
  });

  it('giữ mốc mới và giá trị wellness khi một lượt cũ kết thúc trễ', async () => {
    const { deps, objects, run } = await setup();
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
    expect(await deps.store.syncState.get(INTERVALS_SYNC_SOURCE)).toMatchObject({
      lastSyncedAt: NEXT_THROUGH,
    });
    expect(await deps.store.healthDaily.listBetween(DAY, DAY)).toEqual(
      ok([
        expect.objectContaining({
          hrvMs: day.hrvMs,
          sleepDurationS: day.sleepDurationS,
          updatedAt: NEXT_THROUGH,
        }),
      ]),
    );
    expect(await deps.store.activities.listBetween(DAY, DAY)).toEqual(
      ok([expect.objectContaining({ sourceActivityId: activity.sourceActivityId })]),
    );
    expect(objects.size).toBe(1);
  });

  it('giữ dòng wellness nhập tay và bỏ qua ngày không có số đo', async () => {
    const { deps, run } = await setup();
    const manual = { ...day, source: 'manual' as const, restingHr: 51 };
    await deps.store.healthDaily.upsert(manual);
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
    expect(await deps.store.healthDaily.listBetween(emptyDay, DAY)).toEqual(
      ok([{ ...manual, updatedAt: THROUGH }]),
    );
  });

  it('đọc đủ trang của hai nguồn và giữ FIT, vòng đã xử lý cùng giá trị wellness còn hiệu lực', async () => {
    const { deps, run } = await setup();
    expect(await run(TIME)).toEqual(ok(undefined));
    const laps = [
      { lapIndex: 0, durationS: 300, distanceM: 1_000, avgHr: 140, maxHr: 155, avgCadence: null },
    ];
    await deps.store.activities.upsert({
      ...activity,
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
    const records = await deps.store.activities.listBetween(DAY, DAY);
    if (!records.ok || records.value.length !== 1) throw new Error('Thiếu bản ghi hoạt động');
    expect(await deps.store.activities.get(records.value[0]!.id)).toEqual(
      ok(expect.objectContaining({ fitObjectKey: 'fit/da-luu.fit', laps })),
    );
    expect(await deps.store.healthDaily.listBetween(DAY, DAY)).toEqual(
      ok([expect.objectContaining({ ...day, restingHr: 50, updatedAt: NEXT_THROUGH })]),
    );
  });

  it('tái sử dụng file đã ghi nếu D1 lỗi và chỉ ghi mốc sau lần chạy lại', async () => {
    const { deps, lines, objects, run } = await setup();
    const failure = vi
      .spyOn(deps.store.activities, 'importFromSync')
      .mockRejectedValueOnce(new Error('Nội dung phải được che'));
    expect(await run(TIME)).toEqual(err('internal'));
    expect(objects.size).toBe(1);
    expect(await deps.store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({
      level: 'warn',
      event: 'sync_failed',
      source: 'intervals_icu',
      code: 'internal',
      requestId: 'fixture-run',
    });
    failure.mockRestore();
    expect(await run(TIME)).toEqual(ok(undefined));
    expect(objects.size).toBe(1);
    expect(await deps.store.syncState.get(INTERVALS_SYNC_SOURCE)).toMatchObject({
      lastSyncedAt: THROUGH,
    });
  });

  it.each(['unauthorized', 'network'] as const)('ghi mã lỗi %s và giữ mốc cũ', async (code) => {
    const { deps, run, lines } = await setup();
    expect(await run(TIME)).toEqual(ok(undefined));
    deps.health.listHealth.mockResolvedValueOnce(err(code));
    expect(await run(NEXT_TIME)).toEqual(err(code));
    expect(await deps.store.syncState.get(INTERVALS_SYNC_SOURCE)).toMatchObject({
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
    const { deps, run } = await setup();
    const list = deps.activities.listActivities;
    list.mockResolvedValue(ok({ items: [], nextCursor: 'lap-lai' }));
    expect(await run(TIME)).toEqual(err('invalid_response'));
    expect(list).toHaveBeenCalledTimes(2);
    let page = 0;
    list.mockImplementation(() => Promise.resolve(ok({ items: [], nextCursor: String(++page) })));
    expect(await run(TIME)).toEqual(err('pagination_limit'));
    expect(page).toBe(32);
    expect(await deps.store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
  });

  it('chặn FIT vượt 10 MiB trước khi ghi file và D1', async () => {
    const { deps, run, objects } = await setup();
    deps.activities.downloadFit.mockResolvedValueOnce(ok(new Uint8Array(10 * 1024 * 1024 + 1)));
    expect(await run(TIME)).toEqual(err('fit_too_large'));
    expect(objects.size).toBe(0);
    expect(await deps.store.activities.listBetween(DAY, DAY)).toEqual(ok([]));
    expect(await deps.store.syncState.get(INTERVALS_SYNC_SOURCE)).toBeNull();
  });
});
