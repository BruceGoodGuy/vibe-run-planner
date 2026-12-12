import {
  LocalDateSchema,
  CrazyPreviewResponseSchema,
  PlanErrorDetailsSchema,
  PlanIfMatchSchema,
  PlanDetailSchema,
  PlanPreviewSchema,
  PlansListSchema,
  type PlanDetail,
} from '@run-planner/contracts';
import { createRepos } from '@run-planner/db';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, realDeps } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';
import { createProfileService } from '../profile';
import { seedPlanTraining } from '../test-support';
import { createPlansService } from './service';

const now = '2026-12-17T00:00:00.000Z';
const today = LocalDateSchema.parse('2026-12-17');
const clock = { nowMs: () => Date.parse(now) };
const root = '/api/plans';
const attempt = 'fc4f3ee3-aa36-40a0-8706-2a5bd743cf17';
const otherAttempt = '0bf36aee-a16c-48c0-91ae-54eb1a02bdec';
const deps = { now: () => now, newId: () => crypto.randomUUID() };
const app = createApp({ ...realDeps(), clock });
const repos = createRepos(env.DB, deps);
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
  args: {
    cookie?: string;
    origin?: string;
    body?: unknown;
    revision?: string;
    db?: D1Database;
  } = {},
) {
  const headers = new Headers({
    Origin: args.origin ?? ORIGIN,
    'Content-Type': 'application/json',
  });
  if (args.cookie) headers.set('Cookie', args.cookie);
  if (args.revision) headers.set('If-Match', `"${args.revision}"`);
  return app.request(
    url(path),
    {
      method: args.body === undefined ? 'GET' : 'POST',
      headers,
      body: args.body === undefined ? undefined : JSON.stringify(args.body),
    },
    fakeEnv({ DB: args.db ?? env.DB }),
  );
}

async function owner(race = form.race) {
  const signed = await app.request(
    url('/api/__test__/session'),
    {
      method: 'POST',
      headers: { Origin: ORIGIN },
    },
    fakeEnv({ ENV: 'test', DB: env.DB }),
  );
  expect(signed.status).toBe(200);
  const { userId } = await signed.json<{ userId: string }>();
  const cookie = signed.headers.get('Set-Cookie')!.split(';')[0]!;
  const repo = repos.forUser(userId);
  await seedPlanTraining(repo, today, now);
  const profile = await app.request(
    url(`/api/profile?attemptId=${attempt}`),
    {
      method: 'PATCH',
      headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, race }),
    },
    fakeEnv({ DB: env.DB }),
  );
  expect(profile.status).toBe(200);
  return { cookie, userId, repo };
}

async function preview(cookie: string, name: string, kind: 'normal' | 'crazy' = 'normal') {
  const response = await request(`${root}/preview?attemptId=${attempt}`, {
    cookie,
    body: { kind, name },
  });
  expect(response.status, await response.clone().text()).toBe(200);
  const value = PlanPreviewSchema.parse(await response.json());
  expect(value.check.results).toHaveLength(15);
  expect(value.check.approvable).toBe(true);
  return { ...value.request, saveId: crypto.randomUUID(), revision: value.revision };
}

async function save(cookie: string, name: string, kind: 'normal' | 'crazy' = 'normal') {
  const body = await preview(cookie, name, kind);
  const response = await request(`${root}?attemptId=${attempt}`, { cookie, body });
  expect(response.status, await response.clone().text()).toBe(201);
  return PlanDetailSchema.parse(await response.json());
}

function activate(cookie: string, draft: PlanDetail, active: PlanDetail | null, db?: D1Database) {
  return request(`${root}/${draft.id}/activate`, {
    cookie,
    db,
    revision: draft.revision,
    body: { expectedActive: active && { id: active.id, revision: active.revision } },
  });
}

function failWrite(
  matches: (queries: readonly string[]) => boolean,
  mode: 'rollback' | 'timeout',
): D1Database {
  const statements = new WeakMap<D1PreparedStatement, string>();
  return {
    prepare(query: string) {
      const prepared = env.DB.prepare(query);
      statements.set(prepared, query);
      const bind = prepared.bind.bind(prepared);
      return new Proxy(prepared, {
        get(target, key, receiver) {
          if (key === 'bind')
            return (...values: unknown[]) => {
              const bound = bind(...values);
              statements.set(bound, query);
              return bound;
            };
          return Reflect.get(target, key, receiver) as unknown;
        },
      });
    },
    async batch(steps: D1PreparedStatement[]) {
      if (!matches(steps.map((step) => statements.get(step) ?? ''))) return env.DB.batch(steps);
      if (mode === 'timeout') {
        await env.DB.batch(steps);
        throw new Error('Test response lost after commit');
      }
      return env.DB.batch([
        steps[0]!,
        env.DB.prepare("select json_extract('incomplete', '$')"),
        ...steps.slice(2),
      ]);
    },
  } as unknown as D1Database;
}

describe('Plans Worker và D1', () => {
  it('kiểm phiên, Origin, body, ETag và cách ly chủ ở các route', async () => {
    const [a, b] = await Promise.all([owner(), owner()]);
    const draft = await save(a.cookie, 'Plan của A');
    const missing = await request(root);
    expect(missing.status).toBe(401);
    expect(missing.headers.get('Cache-Control')).toBe('no-store');
    expect(
      (
        await request(root + '/preview', {
          cookie: a.cookie,
          origin: 'https://outside.test',
          body: {},
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(root + '/preview', {
          cookie: a.cookie,
          body: { kind: 'normal', name: 'A', approvable: true },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(root + '/' + draft.id + '/activate', {
          cookie: a.cookie,
          body: { expectedActive: null },
        })
      ).status,
    ).toBe(400);
    expect((await activate(a.cookie, { ...draft, revision: 'f'.repeat(64) }, null)).status).toBe(
      412,
    );
    expect((await request(root + '/' + draft.id, { cookie: b.cookie })).status).toBe(404);
    expect((await activate(b.cookie, draft, null)).status).toBe(404);
    const listed = await request(root, { cookie: b.cookie });
    expect(listed.headers.get('Cache-Control')).toBe('no-store');
    expect(PlansListSchema.parse(await listed.json())).toEqual({
      active: null,
      items: [],
      nextCursor: null,
    });
  });

  it('lưu Crazy từ mã nội dung API cũ, đọc lại và kích hoạt thủ công', async () => {
    const race = { ...form.race, date: '2027-01-10' };
    const { cookie, repo } = await owner(race);
    const response = await request(`${root}/crazy/preview?attemptId=${attempt}`, {
      cookie,
      body: { race: { date: race.date, distanceM: race.distanceM }, benchmarkChoice: 'reuse' },
    });
    expect(response.status).toBe(200);
    expect(CrazyPreviewResponseSchema.safeParse(await response.json()).success).toBe(true);
    const revision = PlanIfMatchSchema.parse(response.headers.get('ETag'));
    const saved = await request(`${root}?attemptId=${attempt}`, {
      cookie,
      body: {
        saveId: crypto.randomUUID(),
        kind: 'crazy',
        name: 'Race gần',
        revision,
        benchmarkChoice: 'reuse',
      },
    });
    expect(saved.status, await saved.clone().text()).toBe(201);
    const draft = PlanDetailSchema.parse(await saved.json());
    expect(draft.status).toBe('draft');
    expect(draft.kind).toBe('crazy');
    const active = await activate(cookie, draft, null);
    expect(active.status, await active.clone().text()).toBe(200);
    expect(active.headers.get('Cache-Control')).toBe('no-store');
    expect(PlanDetailSchema.parse(await active.json()).status).toBe('active');
    const list = await repo.plans.list(undefined);
    expect(list).toMatchObject({ ok: true, value: { active: { id: draft.id }, items: [] } });
  });

  it('chặn khi V01 đổi sau preview và không mất plan đang áp dụng', async () => {
    const { cookie, repo } = await owner();
    const current = await save(cookie, 'Đang dùng');
    expect((await activate(cookie, current, null)).status).toBe(200);
    const next = await save(cookie, 'Bản đã lưu');
    const body = await preview(cookie, 'Chỉ xem trước');
    await repo.planProfile.saveItems(
      { pain: { confirmedOn: today, attemptId: otherAttempt, locations: {} } },
      'user',
    );

    const rejected = await request(`${root}?attemptId=${attempt}`, { cookie, body });
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toMatchObject({ error: { code: 'plan_inputs_unavailable' } });
    const blocked = await activate(cookie, next, current);
    expect(blocked.status).toBe(409);
    const failure: unknown = await blocked.json();
    expect(failure).toMatchObject({ error: { code: 'plan_blocked' } });
    const { check } = PlanErrorDetailsSchema.parse(failure);
    expect(check?.approvable).toBe(false);
    expect(check?.results).toHaveLength(15);
    expect(check?.results[0]).toMatchObject({ code: 'V01', status: 'fail' });
    expect(await repo.plans.list(undefined)).toMatchObject({
      value: { active: { id: current.id }, items: [{ id: next.id, status: 'draft' }] },
    });
  });

  it('phát hiện snapshot đầu vào mới dù hồ sơ vẫn đủ', async () => {
    const { cookie, repo } = await owner();
    const draft = await save(cookie, 'Trước khi đổi lịch');
    const body = await preview(cookie, 'Đã xem');
    await repo.planProfile.saveItems(
      {
        availability: { ...form.availability, longRunWeekday: 6, confirmedOn: today },
      },
      'user',
    );
    const staleSave = await request(`${root}?attemptId=${attempt}`, { cookie, body });
    expect(staleSave.status).toBe(409);
    expect(await staleSave.json()).toMatchObject({ error: { code: 'plan_inputs_changed' } });
    const staleActivation = await activate(cookie, draft, null);
    expect(staleActivation.status).toBe(409);
    expect(await staleActivation.json()).toMatchObject({ error: { code: 'plan_inputs_changed' } });
  });

  it('yêu cầu xem lại cả khi chi tiết V01 đổi mà trạng thái vẫn đạt', async () => {
    const { cookie, repo } = await owner();
    const draft = await save(cookie, 'Trước giờ xuất phát mới');
    const body = await preview(cookie, 'Đã xem');
    await repo.planProfile.saveItems(
      {
        race: {
          ...form.race,
          date: LocalDateSchema.parse(form.race.date),
          startTime: '06:30',
          confirmedOn: today,
        },
      },
      'user',
    );
    const staleSave = await request(`${root}?attemptId=${attempt}`, { cookie, body });
    expect(staleSave.status).toBe(409);
    expect(await staleSave.json()).toMatchObject({
      error: { code: 'plan_inputs_changed' },
      check: { approvable: true },
    });
    const staleActivation = await activate(cookie, draft, null);
    expect(staleActivation.status).toBe(409);
    expect(await staleActivation.json()).toMatchObject({
      error: { code: 'plan_inputs_changed' },
      check: { approvable: true },
    });
  });

  it('giới hạn lịch quá xa ở Worker trước khi sinh', async () => {
    const { cookie } = await owner({ ...form.race, date: '9999-02-21' });
    const response = await request(`${root}/preview?attemptId=${attempt}`, {
      cookie,
      body: { kind: 'normal', name: 'Race quá xa' },
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: 'plan_generation_failed' },
      reason: 'STANDARD_PLAN_TOO_FAR',
    });
  });

  it('hai người dùng dùng cùng UUID lần lưu nhưng nhận ID plan riêng', async () => {
    const [a, b] = await Promise.all([owner(), owner()]);
    const [left, right] = await Promise.all([preview(a.cookie, 'A'), preview(b.cookie, 'B')]);
    const path = `${root}?attemptId=${attempt}`;
    const [one, two] = await Promise.all([
      request(path, { cookie: a.cookie, body: left }),
      request(path, { cookie: b.cookie, body: { ...right, saveId: left.saveId } }),
    ]);
    expect([one.status, two.status]).toEqual([201, 201]);
    const first = PlanDetailSchema.parse(await one.json());
    const second = PlanDetailSchema.parse(await two.json());
    expect(first.id).not.toBe(second.id);
    expect((await request(root + '/' + first.id, { cookie: b.cookie })).status).toBe(404);
  });

  it('V13 chặn kích hoạt nếu projection bài đã lưu khác lịch tái sinh', async () => {
    const { cookie, userId } = await owner();
    const draft = await save(cookie, 'Lịch thử đối chiếu');
    await env.DB.prepare(
      'UPDATE workouts SET planned_distance_m = planned_distance_m + 1 WHERE user_id = ? AND plan_id = ? AND seq = 1',
    )
      .bind(userId, draft.id)
      .run();
    const blocked = await activate(cookie, draft, null);
    expect(blocked.status).toBe(409);
    const failure: unknown = await blocked.json();
    expect(failure).toMatchObject({ error: { code: 'plan_blocked' } });
    expect(PlanErrorDetailsSchema.parse(failure).check?.results[12]).toMatchObject({
      code: 'V13',
      status: 'fail',
    });
  });

  it('yêu cầu xem lại nháp Crazy khi ngày chạy dài đã chọn bị bỏ', async () => {
    const { cookie, repo } = await owner({ ...form.race, date: '2027-01-10' });
    const path = `${root}?attemptId=${attempt}`;
    const input = { kind: 'crazy', name: 'Race gần', longRunWeekday: 7 };
    const preview = await request(`${root}/preview?attemptId=${attempt}`, { cookie, body: input });
    expect(preview.status).toBe(200);
    const { revision } = PlanPreviewSchema.parse(await preview.json());
    const saved = await request(path, {
      cookie,
      body: { ...input, saveId: crypto.randomUUID(), revision },
    });
    expect(saved.status).toBe(201);
    const draft = PlanDetailSchema.parse(await saved.json());
    await repo.planProfile.saveItems(
      {
        availability: {
          days: form.availability.days.filter(({ weekday }) => weekday !== 7),
          longRunWeekday: 6,
          confirmedOn: today,
        },
      },
      'user',
    );
    const blocked = await activate(cookie, draft, null);
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ error: { code: 'plan_inputs_changed' } });
  });

  it.each([false, true])(
    'chỉ một lượt kích hoạt qua D1 khi cả hai đã kiểm (có active trước = %s)',
    async (hasActive) => {
      const { cookie, repo, userId } = await owner();
      const first = hasActive ? await save(cookie, 'Plan cũ') : null;
      if (first) expect((await activate(cookie, first, null)).status).toBe(200);
      const [a, b] = await Promise.all([save(cookie, 'Mới A'), save(cookie, 'Mới B')]);
      let reached = 0;
      let release!: () => void;
      const barrier = new Promise<void>((resolve) => {
        release = resolve;
      });
      const service = createPlansService(
        {
          ...repo.plans,
          async activate(input) {
            reached++;
            if (reached === 2) release();
            await barrier;
            return repo.plans.activate(input);
          },
        },
        createProfileService(repo.planProfile, clock).inspect,
        () => today,
        userId,
      );
      const [left, right] = await Promise.all([
        service.activate(a.id, a.revision, first),
        service.activate(b.id, b.revision, first),
      ]);
      expect([left.ok, right.ok].filter(Boolean)).toHaveLength(1);
      const winner = left.ok ? a : b;
      const loser = left.ok ? b : a;
      const state = await repo.plans.list(undefined);
      expect(state.ok).toBe(true);
      if (!state.ok) throw new Error(state.error);
      expect(state.value.active?.id).toBe(winner.id);
      expect(state.value.items.find(({ id }) => id === loser.id)?.status).toBe('draft');
      if (first)
        expect(state.value.items.find(({ id }) => id === first.id)?.status).toBe('archived');
    },
  );

  it('ghi có điều kiện nếu nguồn đổi ngay trước batch kích hoạt', async () => {
    const { cookie, repo, userId } = await owner();
    const current = await save(cookie, 'Đang áp dụng');
    const next = await save(cookie, 'Thay thế');
    expect((await activate(cookie, current, null)).status).toBe(200);
    const service = createPlansService(
      {
        ...repo.plans,
        async activate(input) {
          await repo.planProfile.saveItems(
            { pain: { confirmedOn: today, attemptId: otherAttempt, locations: {} } },
            'user',
          );
          return repo.plans.activate(input);
        },
      },
      createProfileService(repo.planProfile, clock).inspect,
      () => today,
      userId,
    );
    expect(await service.activate(next.id, next.revision, current)).toMatchObject({
      error: { code: 'plan_inputs_changed' },
    });
    expect(await repo.plans.list(undefined)).toMatchObject({
      value: { active: { id: current.id } },
    });
  });

  it('rollback khi câu kích hoạt lỗi sau câu lưu trữ', async () => {
    const { cookie, repo } = await owner();
    const current = await save(cookie, 'Giữ nguyên');
    const next = await save(cookie, 'Mới');
    expect((await activate(cookie, current, null)).status).toBe(200);
    const db = failWrite(
      (queries) => queries[0]?.startsWith('update "plans"') ?? false,
      'rollback',
    );
    expect((await activate(cookie, next, current, db)).status).toBe(500);
    expect(await repo.plans.list(undefined)).toMatchObject({
      value: {
        active: { id: current.id },
        items: [expect.objectContaining({ id: next.id, status: 'draft' })],
      },
    });
    expect((await activate(cookie, next, current)).status).toBe(200);
  });

  it('thử lại cùng UUID sau mất phản hồi và không ghi lịch lần hai', async () => {
    const { cookie, repo } = await owner();
    const body = await preview(cookie, 'Lưu an toàn');
    const db = failWrite(
      (queries) => queries[0]?.startsWith('insert into "plans"') ?? false,
      'timeout',
    );
    const path = `${root}?attemptId=${attempt}`;
    expect((await request(path, { cookie, body, db })).status).toBe(500);
    const listed = await repo.plans.list(undefined);
    if (!listed.ok || listed.value.items.length !== 1) throw new Error('Thiếu bản nháp đã ghi');
    const id = listed.value.items[0]!.id;
    const before = await repo.plans.get(id);
    expect(before).toMatchObject({ ok: true });
    const retry = await request(path, { cookie, body });
    expect(retry.status).toBe(201);
    expect(PlanDetailSchema.parse(await retry.json())).toMatchObject({
      id,
      status: 'draft',
    });
    expect(await repo.plans.get(id)).toEqual(before);
    expect((await request(path, { cookie, body: { ...body, name: 'Đổi nội dung' } })).status).toBe(
      409,
    );
  });

  it('đọc lại trạng thái sau khi batch kích hoạt đã ghi nhưng mất phản hồi', async () => {
    const { cookie } = await owner();
    const current = await save(cookie, 'Đang áp dụng');
    const next = await save(cookie, 'Thay thế');
    expect((await activate(cookie, current, null)).status).toBe(200);
    const db = failWrite((queries) => queries[0]?.startsWith('update "plans"') ?? false, 'timeout');
    expect((await activate(cookie, next, current, db)).status).toBe(500);
    expect((await activate(cookie, next, current)).status).toBe(409);
    const reread = await request(`${root}/${next.id}`, { cookie });
    expect(PlanDetailSchema.parse(await reread.json())).toMatchObject({
      status: 'active',
      active: { id: next.id },
    });
    const archived = await request(`${root}/${current.id}`, { cookie });
    expect(PlanDetailSchema.parse(await archived.json())).toMatchObject({ status: 'archived' });
  });
});
