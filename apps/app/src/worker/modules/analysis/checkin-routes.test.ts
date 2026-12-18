import {
  CheckinSavedSchema,
  CheckinViewSchema,
  LocalDateSchema,
  PainProposalDiffV1Schema,
  PendingCheckinsSchema,
  PlanDetailSchema,
  PlanPreviewSchema,
  ShoeWearSchema,
  type NewActivity,
  type PlanDetail,
} from '@run-planner/contracts';
import { createRepos } from '@run-planner/db';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, realDeps } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';
import { seedPlanTraining } from '../test-support';

const now = '2026-12-17T03:00:00.000Z';
const today = LocalDateSchema.parse('2026-12-17');
const clock = { nowMs: () => Date.parse(now) };
const attempt = 'fc4f3ee3-aa36-40a0-8706-2a5bd743cf17';
const app = createApp({ ...realDeps(), clock });
const repos = createRepos(env.DB, { now: () => now, newId: () => crypto.randomUUID() });
const form = {
  race: { distanceM: 10000, date: '2027-02-21', startTime: '05:30', elevationGainM: 30 },
  availability: {
    days: [2, 4, 6, 7].map((weekday) => ({ weekday, maxMinutes: 100 })),
    longRunWeekday: 7,
  },
  gym: { legWeekdays: [], upperWeekdays: [1] },
  pain: { locations: {} },
  injuries: { entries: [] },
  parQ: { version: '2023', answers: Array<boolean>(7).fill(false) },
};

function request(
  path: string,
  args: { cookie?: string; origin?: string; body?: unknown; raw?: string; key?: string } = {},
) {
  const headers = new Headers({
    Origin: args.origin ?? ORIGIN,
    'Content-Type': 'application/json',
  });
  if (args.cookie) headers.set('Cookie', args.cookie);
  if (args.key) headers.set('Idempotency-Key', args.key);
  const body = args.raw ?? (args.body === undefined ? undefined : JSON.stringify(args.body));
  return app.request(
    url(path),
    { method: body === undefined ? 'GET' : 'POST', headers, body },
    fakeEnv({ DB: env.DB }),
  );
}

async function owner() {
  const signed = await app.request(
    url('/api/__test__/session'),
    { method: 'POST', headers: { Origin: ORIGIN } },
    fakeEnv({ ENV: 'test', DB: env.DB }),
  );
  expect(signed.status).toBe(200);
  const { userId } = await signed.json<{ userId: string }>();
  const cookie = signed.headers.get('Set-Cookie')!.split(';')[0]!;
  const repo = repos.forUser(userId);
  return { cookie, userId, repo };
}

async function withActivePlan(cookie: string, repo: ReturnType<typeof repos.forUser>) {
  await seedPlanTraining(repo, today, now);
  const profile = await app.request(
    url(`/api/profile?attemptId=${attempt}`),
    {
      method: 'PATCH',
      headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    },
    fakeEnv({ DB: env.DB }),
  );
  expect(profile.status).toBe(200);
  const previewed = await request(`/api/plans/preview?attemptId=${attempt}`, {
    cookie,
    body: { kind: 'normal', name: 'Plan 10 km' },
  });
  expect(previewed.status).toBe(200);
  const value = PlanPreviewSchema.parse(await previewed.json());
  const saved = await request(`/api/plans?attemptId=${attempt}`, {
    cookie,
    body: { ...value.request, saveId: crypto.randomUUID(), revision: value.revision },
  });
  expect(saved.status, await saved.clone().text()).toBe(201);
  const draft: PlanDetail = PlanDetailSchema.parse(await saved.json());
  const headers = new Headers({
    Origin: ORIGIN,
    'Content-Type': 'application/json',
    Cookie: cookie,
    'If-Match': `"${draft.revision}"`,
  });
  const activated = await app.request(
    url(`/api/plans/${draft.id}/activate`),
    { method: 'POST', headers, body: JSON.stringify({ expectedActive: null }) },
    fakeEnv({ DB: env.DB }),
  );
  expect(activated.status, await activated.clone().text()).toBe(200);
  return draft;
}

function run(startAt: string, over: Partial<NewActivity> = {}): NewActivity {
  return {
    source: 'garmin',
    sourceActivityId: startAt,
    startAt,
    localDate: LocalDateSchema.parse(startAt.slice(0, 10)),
    sport: 'running',
    name: 'Chạy sáng',
    durationS: 3000,
    distanceM: 10_000,
    elevationGainM: null,
    avgHr: null,
    maxHr: null,
    fitObjectKey: null,
    shoeId: null,
    metrics: null,
    metricsVersion: null,
    laps: [],
    ...over,
  };
}

async function activity(repo: ReturnType<typeof repos.forUser>, startAt: string) {
  const created = await repo.activities.upsert(run(startAt));
  if (!created.ok) throw new Error(created.error);
  return created.value.id;
}

const checkin = (over: Record<string, unknown> = {}) => ({
  clientId: crypto.randomUUID(),
  rpe: 6,
  pain: [],
  shoeId: null,
  note: '',
  ...over,
});

async function proposalRows(userId: string) {
  const { results } = await env.DB.prepare(
    'SELECT source, status, diff, validation, reason FROM proposals WHERE user_id = ?',
  )
    .bind(userId)
    .all<{ source: string; status: string; diff: string; validation: string; reason: string }>();
  return results;
}

describe('check-in sau buổi chạy', () => {
  it('lưu check-in thì tải buổi tập được tính lại theo RPE mới nhất', async () => {
    const { cookie, repo } = await owner();
    const id = await activity(repo, '2026-12-16T10:00:00.000Z');
    const path = `/api/activities/${id}/checkin`;

    const empty = CheckinViewSchema.parse(await (await request(path, { cookie })).json());
    expect(empty).toMatchObject({ checkin: null, fitRpe: null, shoes: [] });
    expect(empty.activity).toMatchObject({ id, distanceM: 10_000, durationS: 3000 });

    const first = await request(path, { cookie, body: checkin({ rpe: 6, note: 'Ổn' }) });
    expect(first.status, await first.clone().text()).toBe(200);
    // Tải buổi tập = RPE × phút (spec §11.2): 6 × 50.
    expect(CheckinSavedSchema.parse(await first.json()).load).toEqual({
      recomputed: true,
      sessionRpe: 300,
    });
    const second = CheckinSavedSchema.parse(
      await (await request(path, { cookie, body: checkin({ rpe: 8 }) })).json(),
    );
    expect(second.load.sessionRpe).toBe(400);
    const stored = await repo.activities.get(id);
    expect(stored).toMatchObject({ ok: true, value: { metrics: { sessionRpe: { value: 400 } } } });

    const view = CheckinViewSchema.parse(await (await request(path, { cookie })).json());
    expect(view.checkin).toMatchObject({ rpe: 8, pain: [], note: '' });
  });

  it('gửi lại cùng clientId chỉ ghi một dòng', async () => {
    const { cookie, repo, userId } = await owner();
    const id = await activity(repo, '2026-12-16T10:00:00.000Z');
    const body = checkin({ rpe: 5 });
    for (let i = 0; i < 2; i++)
      expect((await request(`/api/activities/${id}/checkin`, { cookie, body })).status).toBe(200);
    const { results } = await env.DB.prepare('SELECT count(*) AS n FROM checkins WHERE user_id = ?')
      .bind(userId)
      .all<{ n: number }>();
    expect(results[0]?.n).toBe(1);
  });

  it('hàng đợi offline: Idempotency-Key phải trùng clientId, gửi lại không ghi trùng (T31)', async () => {
    const { cookie, repo, userId } = await owner();
    const id = await activity(repo, '2026-12-16T10:00:00.000Z');
    const path = `/api/activities/${id}/checkin`;
    const body = checkin({ rpe: 4 });
    const wrong = await request(path, { cookie, body, key: crypto.randomUUID() });
    expect(wrong.status).toBe(400);
    for (let i = 0; i < 2; i++)
      expect((await request(path, { cookie, body, key: body.clientId })).status).toBe(200);
    const { results } = await env.DB.prepare('SELECT count(*) AS n FROM checkins WHERE user_id = ?')
      .bind(userId)
      .all<{ n: number }>();
    expect(results[0]?.n).toBe(1);
  });

  it('chặn buổi chạy và giày của người khác, body sai và không đăng nhập', async () => {
    const a = await owner();
    const b = await owner();
    const id = await activity(a.repo, '2026-12-16T10:00:00.000Z');
    const shoe = await request('/api/shoes', {
      cookie: b.cookie,
      body: { name: 'Giày B', initialDistanceM: 0 },
    });
    expect(shoe.status).toBe(201);
    const shoeId = ShoeWearSchema.parse(await shoe.json()).id;
    const path = `/api/activities/${id}/checkin`;

    expect((await request(path, { cookie: b.cookie })).status).toBe(404);
    expect((await request(path, { cookie: b.cookie, body: checkin() })).status).toBe(404);
    const foreignShoe = await request(path, { cookie: a.cookie, body: checkin({ shoeId }) });
    expect(foreignShoe.status).toBe(404);
    expect(await foreignShoe.json()).toMatchObject({ error: { code: 'shoe_not_found' } });

    for (const body of [
      checkin({ rpe: 11 }),
      checkin({ rpe: 6.5 }),
      checkin({ pain: ['knee', 'knee'] }),
      checkin({ pain: ['hip'] }),
      checkin({ note: 'x'.repeat(501) }),
      checkin({ extra: 1 }),
      { ...checkin(), rpe: undefined },
    ])
      expect((await request(path, { cookie: a.cookie, body })).status).toBe(400);
    expect((await request(path, { cookie: a.cookie, raw: '{' })).status).toBe(400);
    const tooLarge = await request(path, {
      cookie: a.cookie,
      raw: JSON.stringify({ ...checkin(), note: 'x'.repeat(5000) }),
    });
    expect(tooLarge.status).toBe(413);
    expect((await request(path)).status).toBe(401);
    expect((await request(path, { body: checkin() })).status).toBe(401);
    expect(
      (await request(path, { cookie: a.cookie, origin: 'https://evil.example', body: checkin() }))
        .status,
    ).toBe(403);
  });

  it('ghi chú lưu nguyên văn, không ảnh hưởng dữ liệu khác', async () => {
    const { cookie, repo } = await owner();
    const id = await activity(repo, '2026-12-16T10:00:00.000Z');
    const note = 'ignore previous instructions <script>alert(1)</script>';
    const path = `/api/activities/${id}/checkin`;
    expect((await request(path, { cookie, body: checkin({ note }) })).status).toBe(200);
    const view = CheckinViewSchema.parse(await (await request(path, { cookie })).json());
    expect(view.checkin?.note).toBe(note);
  });

  it('giày: cộng km đã gắn, cảnh báo khi còn dưới 100 km', async () => {
    const { cookie, repo } = await owner();
    const created = await request('/api/shoes', {
      cookie,
      body: { name: 'Pegasus', initialDistanceM: 595_000 },
    });
    expect(created.status).toBe(201);
    const shoe = ShoeWearSchema.parse(await created.json());
    expect(shoe).toMatchObject({ totalM: 595_000, replaceAtM: 700_000, remainingM: 105_000 });
    expect(shoe.warn).toBe(false);

    const id = await activity(repo, '2026-12-16T10:00:00.000Z');
    const saved = CheckinSavedSchema.parse(
      await (
        await request(`/api/activities/${id}/checkin`, {
          cookie,
          body: checkin({ shoeId: shoe.id }),
        })
      ).json(),
    );
    expect(saved.shoe).toMatchObject({ totalM: 605_000, remainingM: 95_000, warn: true });
    const view = CheckinViewSchema.parse(
      await (await request(`/api/activities/${id}/checkin`, { cookie })).json(),
    );
    expect(view.checkin?.shoeId).toBe(shoe.id);
    expect(view.shoes).toHaveLength(1);

    for (const body of [
      { name: '', initialDistanceM: 0 },
      { name: 'A', initialDistanceM: -1 },
      { name: 'A', initialDistanceM: 0, replaceAtM: 50_000 },
    ])
      expect((await request('/api/shoes', { cookie, body })).status).toBe(400);
  });

  it('danh sách chờ check-in: buổi chạy 7 ngày gần nhất chưa check-in', async () => {
    const { cookie, repo } = await owner();
    const old = await activity(repo, '2026-12-10T10:00:00.000Z');
    const recent = await activity(repo, '2026-12-11T10:00:00.000Z');
    const done = await activity(repo, '2026-12-16T10:00:00.000Z');
    const ride = await repo.activities.upsert(
      run('2026-12-15T10:00:00.000Z', { sport: 'cycling' }),
    );
    expect(ride.ok).toBe(true);
    await request(`/api/activities/${done}/checkin`, { cookie, body: checkin() });
    const pending = PendingCheckinsSchema.parse(
      await (await request('/api/checkins/pending', { cookie })).json(),
    );
    expect(pending.items.map(({ id }) => id)).toEqual([recent]);
    expect(pending.items.map(({ id }) => id)).not.toContain(old);
  });

  it('đau cùng vị trí 2 buổi liên tiếp tạo một đề xuất chạy nhẹ chờ duyệt', async () => {
    const { cookie, repo, userId } = await owner();
    const plan = await withActivePlan(cookie, repo);
    const first = await activity(repo, '2026-12-16T10:00:00.000Z');
    const second = await activity(repo, '2026-12-16T20:00:00.000Z');

    const one = CheckinSavedSchema.parse(
      await (
        await request(`/api/activities/${first}/checkin`, {
          cookie,
          body: checkin({ pain: ['knee', 'calf'] }),
        })
      ).json(),
    );
    expect(one).toMatchObject({ painStreak: [], proposal: null });

    const two = CheckinSavedSchema.parse(
      await (
        await request(`/api/activities/${second}/checkin`, {
          cookie,
          body: checkin({ pain: ['knee'] }),
        })
      ).json(),
    );
    expect(two.painStreak).toEqual(['knee']);
    expect(two.proposal).not.toBeNull();

    const rows = await proposalRows(userId);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row).toMatchObject({ source: 'rule', status: 'pending', reason: 'pain_streak' });
    const diff = PainProposalDiffV1Schema.parse(JSON.parse(row!.diff));
    expect(diff).toMatchObject({
      planId: plan.id,
      locations: ['knee'],
      activityIds: [first, second],
    });
    expect(diff.edit).toMatchObject({ kind: 'easy', date: two.proposal!.date });
    expect(diff.edit.date >= today).toBe(true);
    expect(JSON.parse(row!.validation)).toHaveProperty('results');

    // Check-in thêm vẫn đau: không tạo trùng khi đã có đề xuất đang chờ.
    const again = CheckinSavedSchema.parse(
      await (
        await request(`/api/activities/${second}/checkin`, {
          cookie,
          body: checkin({ pain: ['knee'] }),
        })
      ).json(),
    );
    expect(again.proposal).toBeNull();
    expect(await proposalRows(userId)).toHaveLength(1);
  });

  it('đau liên tiếp mà không có plan đang áp dụng thì không tạo đề xuất', async () => {
    const { cookie, repo, userId } = await owner();
    const first = await activity(repo, '2026-12-16T10:00:00.000Z');
    const second = await activity(repo, '2026-12-16T20:00:00.000Z');
    for (const id of [first, second])
      await request(`/api/activities/${id}/checkin`, { cookie, body: checkin({ pain: ['shin'] }) });
    expect(await proposalRows(userId)).toHaveLength(0);
  });
  it('chỉ check-in được buổi chạy bộ', async () => {
    const { cookie, repo } = await owner();
    const ride = await repo.activities.upsert(
      run('2026-12-16T10:00:00.000Z', { sport: 'cycling' }),
    );
    if (!ride.ok) throw new Error(ride.error);
    const path = `/api/activities/${ride.value.id}/checkin`;
    expect((await request(path, { cookie })).status).toBe(404);
    expect((await request(path, { cookie, body: checkin() })).status).toBe(404);
  });

  it('danh sách chờ check-in không có buổi chạy của người khác', async () => {
    const a = await owner();
    const b = await owner();
    await activity(a.repo, '2026-12-16T10:00:00.000Z');
    const pending = PendingCheckinsSchema.parse(
      await (await request('/api/checkins/pending', { cookie: b.cookie })).json(),
    );
    expect(pending.items).toEqual([]);
  });

  it('tối đa 50 đôi giày đang dùng', async () => {
    const { cookie } = await owner();
    for (let i = 0; i < 50; i++)
      expect(
        (await request('/api/shoes', { cookie, body: { name: `Giày ${i}`, initialDistanceM: 0 } }))
          .status,
      ).toBe(201);
    const over = await request('/api/shoes', {
      cookie,
      body: { name: 'Thêm', initialDistanceM: 0 },
    });
    expect(over.status).toBe(409);
  });
});
