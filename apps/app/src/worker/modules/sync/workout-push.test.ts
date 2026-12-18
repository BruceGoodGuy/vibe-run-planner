import { WorkoutPushOverviewSchema } from '@run-planner/contracts';
import { createRepos } from '@run-planner/db';
import { resetAllUsers } from '@run-planner/db/testing';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, createScheduled, realDeps } from '../../index';
import { calendarTitle } from './workout-push';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';
import { fakeIntervals } from '../../testing/fake-intervals';

const today = '2026-12-17';
const apiKey = 'khoa-thu-khong-phai-that';
const segments = (distanceM: number) =>
  JSON.stringify([
    {
      zone: 'E',
      distanceM,
      durationS: 1700,
      target: { method: 'pace', pace: { fastS: 324, slowS: 356 } },
    },
  ]);

let nowMs = 0;
let intervals = fakeIntervals();
const clock = { nowMs: () => nowMs };
const deps = {
  ...realDeps(),
  clock,
  fetcher: ((...args) => intervals.fetcher(...args)) as typeof fetch,
};
const repos = createRepos(env.DB, {
  now: () => new Date(nowMs).toISOString(),
  newId: () => crypto.randomUUID(),
});
const scheduled = createScheduled(deps);
const app = createApp(deps);
const workerEnv = () => fakeEnv({ DB: env.DB, INTERVALS_API_KEY: apiKey });

/** Một lượt cron, 30 phút sau lượt trước. */
async function cron() {
  nowMs += 30 * 60_000;
  await scheduled(workerEnv());
}

async function addPlan(userId: string, dates: readonly string[]) {
  const id = crypto.randomUUID();
  const repo = repos.forUser(userId).plans;
  const saved = await repo.save(
    {
      id,
      kind: 'normal',
      name: 'Plan thử',
      raceDate: '2027-02-21',
      engineVersion: 1,
      inputsSnapshot: '{}',
      inputsHash: 'x',
      validation: '{}',
    },
    dates.map((localDate, index) => ({
      seq: index + 1,
      localDate,
      type: 'aerobic_endurance',
      title: `Bài ${index + 1}`,
      structure: segments(5000 + index),
      trace: '{}',
      criteria: '{}',
      plannedDistanceM: 5000,
      plannedDurationS: 1700,
    })),
    await repo.sourceRevision(today),
    today,
  );
  expect(saved.ok).toBe(true);
  await env.DB.batch([
    env.DB.prepare(
      `update plans set status = 'archived' where user_id = ? and status = 'active'`,
    ).bind(userId),
    env.DB.prepare(`update plans set status = 'active' where id = ?`).bind(id),
  ]);
  return id;
}

/** Như `plans.update`: đổi nội dung và đánh dấu cần gửi lại. */
const edit = (planId: string, seq: number, title: string) =>
  env.DB.prepare(
    `update workouts set title = ?, push_attempts = min(push_attempts, 1), push_error = null,
       push_status = case push_status when 'sending' then 'sending' else 'pending' end
     where plan_id = ? and seq = ?`,
  )
    .bind(title, planId, seq)
    .run();

async function statuses(planId: string) {
  const { results } = await env.DB.prepare(
    `select push_status as status, push_error as error, push_attempts as attempts,
       external_event_id as event from workouts where plan_id = ? order by seq`,
  )
    .bind(planId)
    .all<{ status: string; error: string | null; attempts: number; event: string | null }>();
  return results;
}

let userId = '';
beforeEach(async () => {
  nowMs = Date.parse(`${today}T01:00:00.000Z`);
  intervals = fakeIntervals();
  await resetAllUsers(env.DB);
  userId = (await repos.authLookup.createUser('Penn')).id;
});
afterEach(() => vi.restoreAllMocks());

/** Tên trên lịch của bài trong plan thử (T74). */
const cal = (title: string) => calendarTitle(title, 'Plan thử');

describe('calendarTitle (T74)', () => {
  it('loại bài trước, rồi tên plan và from0; tên plan dài thì cắt', () => {
    expect(calendarTitle('Chạy nhẹ', 'Crazy 10K')).toBe('Chạy nhẹ · Crazy 10K · from0');
    expect(calendarTitle('Chạy nhẹ', null)).toBe('Chạy nhẹ · from0');
    expect(calendarTitle('Chạy nhẹ', '  ')).toBe('Chạy nhẹ · from0');
    const long = calendarTitle('Tempo', 'x'.repeat(60));
    expect(long).toBe(`Tempo · ${'x'.repeat(39)}… · from0`);
  });

  it('bỏ ký tự điều khiển, không tách đôi emoji khi cắt', () => {
    expect(calendarTitle('Chạy nhẹ', 'Plan\nmới\tnè')).toBe('Chạy nhẹ · Plan mới nè · from0');
    const emoji = calendarTitle('Tempo', `${'x'.repeat(38)}🏃🏃🏃`);
    expect(emoji).toBe(`Tempo · ${'x'.repeat(38)}🏃… · from0`);
  });
});

describe('gửi bài tới intervals.icu', () => {
  it('chỉ gửi từ hôm nay tới hết ngày thứ 14, chạy lại không gửi thêm', async () => {
    const planId = await addPlan(userId, ['2026-12-16', today, '2026-12-30', '2026-12-31']);
    await cron();
    await cron();
    expect([...intervals.events.values()].map((event) => event.start_date_local)).toEqual([
      '2026-12-17T00:00:00',
      '2026-12-30T00:00:00',
    ]);
    expect(intervals.calls).toEqual(['POST /bulk']);
    expect((await statuses(planId)).map(({ status }) => status)).toEqual([
      'pending',
      'sent',
      'sent',
      'pending',
    ]);

    // Sang ngày mới (giờ Việt Nam) thì bài ngày 31 vào cửa sổ.
    nowMs = Date.parse('2026-12-17T17:00:00.000Z');
    await cron();
    expect(intervals.events.size).toBe(3);
  });

  it('gửi xong mà mất phản hồi: lượt sau sửa đúng bài đó, không tạo bài trùng', async () => {
    const planId = await addPlan(userId, [today, '2026-12-19']);
    intervals.loseResponse = true;
    await cron();
    expect(await statuses(planId)).toMatchObject([
      { status: 'pending', error: 'network', attempts: 1, event: null },
      { status: 'pending', error: 'network', attempts: 1, event: null },
    ]);
    intervals.loseResponse = false;
    await cron();
    expect(intervals.events.size).toBe(2);
    expect(await statuses(planId)).toMatchObject([
      { status: 'sent', error: null, attempts: 0, event: '1' },
      { status: 'sent', error: null, attempts: 0, event: '2' },
    ]);
  });

  it('đổi bài thì sự kiện cũ đổi theo, chỉ gửi bài đã đổi', async () => {
    const planId = await addPlan(userId, [today, '2026-12-19']);
    await cron();
    await edit(planId, 2, 'Tên mới');
    let sent = 0;
    intervals.before = (body) => {
      sent += body.length;
      return undefined;
    };
    await cron();
    expect(sent).toBe(1);
    expect([...intervals.events.values()].map(({ id, name }) => [id, name])).toEqual([
      [1, cal('Bài 1')],
      [2, cal('Tên mới')],
    ]);
  });

  it('bài bị sửa đúng lúc đang gửi: gửi lại bản mới ngay trong lượt đó', async () => {
    const planId = await addPlan(userId, [today]);
    intervals.before = async () => {
      intervals.before = undefined;
      await edit(planId, 1, 'Sửa giữa chừng');
      return undefined;
    };
    await cron();
    expect([...intervals.events.values()]).toMatchObject([{ id: 1, name: cal('Sửa giữa chừng') }]);
    expect(await statuses(planId)).toMatchObject([{ status: 'sent' }]);
  });

  it('hai lượt chạy cùng lúc không gửi chung một bài', async () => {
    await addPlan(userId, [today]);
    await Promise.all([scheduled(workerEnv()), scheduled(workerEnv())]);
    expect(intervals.calls).toEqual(['POST /bulk']);
  });

  it('lỗi tạm thời: thử tối đa 5 lần rồi dừng, bấm gửi lại thì chạy tiếp', async () => {
    const planId = await addPlan(userId, [today]);
    intervals.before = () => new Response(null, { status: 503 });
    for (let i = 0; i < 7; i++) await cron();
    expect(intervals.calls).toHaveLength(5);
    expect(await statuses(planId)).toMatchObject([{ status: 'error', error: 'network' }]);

    intervals.before = undefined;
    expect(await callApi('/api/sync/workouts/retry', 'POST')).toMatchObject({
      connected: true,
      items: [{ status: 'sent', error: null }],
    });
    expect(intervals.events.size).toBe(1);
  });

  it('key bị từ chối: dừng ngay, không gọi nữa, và key không vào log', async () => {
    const lines: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line));
    const planId = await addPlan(userId, [today, '2026-12-19']);
    intervals.before = () => new Response(null, { status: 401 });
    await cron();
    await cron();
    expect(intervals.calls).toHaveLength(1);
    expect(await statuses(planId)).toMatchObject([
      { status: 'error', error: 'unauthorized' },
      { status: 'error', error: 'unauthorized' },
    ]);
    expect(lines.join('\n')).toContain('workout_push_failed');
    expect(lines.join('\n')).not.toContain(apiKey);
    expect(lines.join('\n')).not.toContain(btoa(`API_KEY:${apiKey}`));
  });

  it('một bài bị từ chối không cản các bài khác', async () => {
    const planId = await addPlan(userId, [today, '2026-12-19', '2026-12-20']);
    intervals.before = (body) =>
      body.some(({ name }) => name === cal('Bài 2'))
        ? new Response(null, { status: 422 })
        : undefined;
    await cron();
    expect(await statuses(planId)).toMatchObject([
      { status: 'sent' },
      { status: 'pending', error: 'rejected' },
      { status: 'sent' },
    ]);
  });

  it('thay plan: xoá bài cũ từ hôm nay, kể cả bài mất phản hồi, giữ sự kiện của Penn', async () => {
    const own = {
      id: 900,
      uid: 'cua-penn',
      start_date_local: today,
      name: 'Yoga',
      description: '',
    };
    const oldPlan = await addPlan(userId, [today, '2026-12-19']);
    await cron();
    await edit(oldPlan, 1, 'Đổi');
    intervals.events.set(own.uid, own);
    // Bài 2 coi như chưa từng nhận được ID.
    await env.DB.prepare(
      `update workouts set external_event_id = null, push_status = 'pending', push_attempts = 1
       where plan_id = ? and seq = 2`,
    )
      .bind(oldPlan)
      .run();
    const newPlan = await addPlan(userId, ['2026-12-18']);
    await cron();
    expect([...intervals.events.values()].map(({ name }) => name)).toEqual(['Yoga', cal('Bài 1')]);
    expect(await statuses(newPlan)).toMatchObject([{ status: 'sent' }]);
    const calls = intervals.calls.length;
    await cron();
    expect(intervals.calls).toHaveLength(calls);
  });

  it('lô bị từ chối rồi gặp lỗi chung khi gửi lẻ: dừng, không gọi tiếp', async () => {
    const planId = await addPlan(userId, [today, '2026-12-19', '2026-12-20']);
    intervals.before = (body) => new Response(null, { status: body.length > 1 ? 422 : 429 });
    await cron();
    expect(intervals.calls).toHaveLength(2);
    expect((await statuses(planId)).map(({ error }) => error)).toEqual(
      Array(3).fill('rate_limited'),
    );
  });

  it('xoá bài plan cũ: lỗi tạm thời thì lượt sau xoá lại', async () => {
    await addPlan(userId, [today]);
    await cron();
    await addPlan(userId, []);
    intervals.before = () => new Response(null, { status: 503 });
    await cron();
    expect(intervals.events.size).toBe(1);
    intervals.before = undefined;
    await cron();
    expect(intervals.events.size).toBe(0);
  });

  it('key hỏng lúc xoá bài plan cũ: đổi key rồi gửi được plan mới thì bài cũ được dọn', async () => {
    await addPlan(userId, [today]);
    await cron();
    await addPlan(userId, ['2026-12-18']);
    intervals.before = () => new Response(null, { status: 401 });
    await cron();
    const calls = intervals.calls.length;
    await cron();
    expect(intervals.calls).toHaveLength(calls);

    // Penn đổi key và kích hoạt luôn plan khác, không bấm Gửi lại.
    intervals.before = undefined;
    await addPlan(userId, ['2026-12-21']);
    await cron();
    await cron();
    expect([...intervals.events.values()].map((event) => event.start_date_local)).toEqual([
      '2026-12-21T00:00:00',
    ]);
  });

  it('thay plan khi bài cũ đang gửi: bài cũ vẫn được dọn', async () => {
    await addPlan(userId, [today]);
    intervals.before = async () => {
      intervals.before = undefined;
      await addPlan(userId, ['2026-12-18']);
      return undefined;
    };
    await cron();
    await cron();
    expect([...intervals.events.values()].map((event) => event.start_date_local)).toEqual([
      '2026-12-18T00:00:00',
    ]);
  });

  it('mất phản hồi rồi dời bài ra ngoài cửa sổ: vẫn sửa đúng sự kiện', async () => {
    const planId = await addPlan(userId, ['2026-12-30']);
    intervals.loseResponse = true;
    await cron();
    intervals.loseResponse = false;
    await edit(planId, 1, 'Đã dời');
    await env.DB.prepare(`update workouts set local_date = '2027-01-02' where plan_id = ?`)
      .bind(planId)
      .run();
    await cron();
    expect([...intervals.events.values()]).toMatchObject([
      { id: 1, name: cal('Đã dời'), start_date_local: '2027-01-02T00:00:00' },
    ]);
  });

  it('lượt gửi chết giữa chừng: chờ 5 phút rồi nhận lại, hết 5 lần thì báo lỗi', async () => {
    const planId = await addPlan(userId, [today]);
    const hang = (attempts: number) =>
      env.DB.prepare(
        `update workouts set push_status = 'sending', push_attempts = ?, push_at = ? where plan_id = ?`,
      )
        .bind(attempts, new Date(nowMs).toISOString(), planId)
        .run();
    await hang(1);
    nowMs += 4 * 60_000;
    await scheduled(workerEnv());
    expect(intervals.calls).toEqual([]);
    nowMs += 2 * 60_000;
    await scheduled(workerEnv());
    expect(await statuses(planId)).toMatchObject([{ status: 'sent' }]);

    await hang(5);
    await cron();
    expect(await statuses(planId)).toMatchObject([{ status: 'error', error: 'network' }]);
    expect(intervals.calls).toHaveLength(1);
  });

  it('cấu trúc bài hỏng trong DB: báo lỗi riêng bài đó, không gửi', async () => {
    const planId = await addPlan(userId, [today, '2026-12-19']);
    await env.DB.prepare(`update workouts set structure = '[]' where plan_id = ? and seq = 1`)
      .bind(planId)
      .run();
    await cron();
    expect(intervals.events.size).toBe(1);
    expect((await statuses(planId))[0]).toMatchObject({
      status: 'error',
      error: 'invalid_workout',
    });
  });

  it('có hơn một người dùng hoặc không có key: không gửi gì', async () => {
    await addPlan(userId, [today]);
    await scheduled(fakeEnv({ DB: env.DB }));
    await scheduled(fakeEnv({ DB: env.DB, ENV: 'development', INTERVALS_API_KEY: apiKey }));
    await repos.authLookup.createUser('Người khác');
    await cron();
    expect(intervals.calls).toEqual([]);
  });
});

async function callApi(path: string, method = 'GET') {
  const signed = await app.request(
    url('/api/__test__/session'),
    {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    fakeEnv({ ENV: 'test', DB: env.DB }),
  );
  const response = await app.request(
    url(path),
    {
      method,
      headers: { Origin: ORIGIN, Cookie: signed.headers.get('Set-Cookie')!.split(';')[0]! },
    },
    workerEnv(),
  );
  expect(response.status).toBe(200);
  return WorkoutPushOverviewSchema.parse(await response.json());
}

describe('GET /api/sync/workouts', () => {
  it('trả các bài từ hôm nay của plan đang áp dụng của chính người gọi', async () => {
    await addPlan(userId, ['2026-12-16', today]);
    const overview = await callApi('/api/sync/workouts');
    expect(overview).toMatchObject({ connected: true, today, items: [{ date: today }] });

    const other = (await repos.authLookup.createUser('Người khác')).id;
    await addPlan(other, [today]);
    const shared = await callApi('/api/sync/workouts');
    expect(shared.connected).toBe(false);
    expect(shared.items).toEqual(overview.items);
  });
});
