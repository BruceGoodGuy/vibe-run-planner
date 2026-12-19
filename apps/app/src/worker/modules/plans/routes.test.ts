import {
  InsightsSchema,
  TodayOverviewSchema,
  LocalDateSchema,
  PLAN_IMPORT_DAYS,
  PLAN_IMPORT_MAX_BYTES,
  PlanImportV1Schema,
  CrazyPreviewResponseSchema,
  PlanErrorDetailsSchema,
  PlanIfMatchSchema,
  PlanDetailSchema,
  PlanPreviewSchema,
  PlansListSchema,
  WorkoutCriteriaSchema,
  WeekEditorSchema,
  WorkoutEditorSchema,
  type PlanDetail,
  type PlanImportV1,
  type WorkoutEdit,
  type WorkoutEditor,
} from '@run-planner/contracts';
import { createRepos } from '@run-planner/db';
import { resetAllUsers } from '@run-planner/db/testing';
import { addDays, BENCHMARK_RULES, daysBetween } from '@run-planner/domain';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, realDeps } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';
import { fakeIntervals } from '../../testing/fake-intervals';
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
    method?: 'PATCH' | 'DELETE';
    revision?: string;
    db?: D1Database;
    worker?: typeof app;
  } = {},
) {
  const headers = new Headers({
    Origin: args.origin ?? ORIGIN,
    'Content-Type': 'application/json',
  });
  if (args.cookie) headers.set('Cookie', args.cookie);
  if (args.revision) headers.set('If-Match', `"${args.revision}"`);
  return (args.worker ?? app).request(
    url(path),
    {
      method: args.method ?? (args.body === undefined ? 'GET' : 'POST'),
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

  it('huỷ plan đang áp dụng rồi xoá; không xoá plan đang áp dụng hay của người khác (T73)', async () => {
    const { cookie, repo } = await owner();
    const other = await owner();
    const draft = await save(cookie, 'Plan huỷ');
    expect((await activate(cookie, draft, null)).status).toBe(200);
    const path = `${root}/${draft.id}`;
    const blocked = await request(path, { cookie, method: 'DELETE' });
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ error: { code: 'plan_active' } });
    expect((await request(path + '/cancel', { cookie: other.cookie, body: {} })).status).toBe(404);
    expect(
      (await request(path + '/cancel', { cookie, origin: 'https://evil.test', body: {} })).status,
    ).toBe(403);
    expect((await request(path + '/cancel', { cookie, body: {} })).status).toBe(204);
    expect((await request(path + '/cancel', { cookie, body: {} })).status).toBe(409);
    expect(await repo.plans.list(undefined)).toMatchObject({ ok: true, value: { active: null } });
    // Bài từ hôm nay còn có thể nằm trên intervals.icu thì chưa cho xoá.
    await env.DB.prepare('UPDATE workouts SET external_event_id = ? WHERE plan_id = ?')
      .bind('42', draft.id)
      .run();
    const pushing = await request(path, { cookie, method: 'DELETE' });
    expect(await pushing.json()).toMatchObject({ error: { code: 'plan_pushing' } });
    await env.DB.prepare('UPDATE workouts SET external_event_id = NULL WHERE plan_id = ?')
      .bind(draft.id)
      .run();
    expect((await request(path, { cookie: other.cookie, method: 'DELETE' })).status).toBe(404);
    expect(
      (await request(path, { cookie, origin: 'https://evil.test', method: 'DELETE' })).status,
    ).toBe(403);
    expect((await request(path, { cookie, method: 'DELETE' })).status).toBe(204);
    expect((await request(path, { cookie })).status).toBe(404);
    const { results } = await env.DB.prepare('SELECT count(*) AS n FROM workouts WHERE plan_id = ?')
      .bind(draft.id)
      .all<{ n: number }>();
    expect(results[0]?.n).toBe(0);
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

const importRoot = root + '/import';
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

async function importDocument(cookie: string): Promise<PlanImportV1> {
  const normal = PlanPreviewSchema.parse(
    await (
      await request(`${root}/preview?attemptId=${attempt}`, {
        cookie,
        body: { kind: 'normal', name: 'Mẫu' },
      })
    ).json(),
  );
  return PlanImportV1Schema.parse({
    format: 'runplanner.plan/v1',
    name: 'Lịch nhập thử',
    start_date: normal.startDate,
    goal: { distance_m: normal.plan.race.distanceM, race_date: normal.plan.race.date },
    weeks: normal.plan.weeks.map(({ workouts }, i) => ({
      week: i + 1,
      workouts: workouts.map((run) => ({
        day: PLAN_IMPORT_DAYS[
          (weekdays.indexOf(new Date(run.date).toUTCString().slice(0, 3)) + 6) % 7
        ],
        kind:
          (
            {
              long_endurance: 'long',
              recovery: 'recovery',
              lactate_threshold: 'tempo',
              vo2max: 'interval',
              race_specific: 'race_specific',
            } as Partial<Record<typeof run.purpose, string>>
          )[run.purpose] ?? 'easy',
        title: 'Bài nhập thử',
        steps: run.segments.map(({ zone, distanceM }) => ({ zone, distance_m: distanceM })),
      })),
    })),
  });
}

function importRequest(
  cookie: string | undefined,
  body: string | Uint8Array<ArrayBuffer> | ReadableStream<Uint8Array>,
  options?: { revision: string; key: string } | { origin: string } | { length: string },
) {
  const saving = options && 'key' in options;
  const headers = new Headers({
    Origin: options && 'origin' in options ? options.origin : ORIGIN,
    'Content-Type': 'application/json',
  });
  if (cookie) headers.set('Cookie', cookie);
  if (saving) {
    headers.set('If-Match', `"${options.revision}"`);
    headers.set('Idempotency-Key', options.key);
  }
  if (options && 'length' in options) headers.set('Content-Length', options.length);
  return app.request(
    url(`${importRoot}${saving ? '' : '/preview'}?attemptId=${attempt}`),
    { method: 'POST', headers, body },
    fakeEnv({ DB: env.DB }),
  );
}

async function importPreview(cookie: string, doc: PlanImportV1) {
  const response = await importRequest(cookie, JSON.stringify(doc));
  expect(response.status, await response.clone().text()).toBe(200);
  return PlanPreviewSchema.parse(await response.json());
}

async function saveImport(cookie: string, doc: PlanImportV1, key = crypto.randomUUID()) {
  const { revision } = await importPreview(cookie, doc);
  const response = await importRequest(cookie, JSON.stringify(doc), { revision, key });
  expect(response.status, await response.clone().text()).toBe(201);
  return PlanDetailSchema.parse(await response.json());
}

describe('Import JSON qua Worker và D1', () => {
  it('đếm byte UTF-8 thực từ luồng và kiểm phiên, Origin trước khi đọc', async () => {
    const { cookie } = await owner();
    const doc = JSON.stringify(await importDocument(cookie));
    const encoder = new TextEncoder();
    const padding = PLAN_IMPORT_MAX_BYTES - encoder.encode(doc).byteLength;
    const exact = encoder.encode(doc + ' '.repeat(padding));
    function stream(bytes: Uint8Array) {
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes.subarray(0, 64));
          controller.enqueue(bytes.subarray(64));
          controller.close();
        },
      });
    }
    expect((await importRequest(undefined, stream(exact))).status).toBe(401);
    expect(
      (await importRequest(cookie, stream(exact), { origin: 'https://outside.test' })).status,
    ).toBe(403);
    expect((await importRequest(cookie, stream(exact))).status).toBe(200);
    const tooBig = encoder.encode(doc + ' '.repeat(padding + 1));
    for (const options of [undefined, { length: '1' }]) {
      const response = await importRequest(cookie, stream(tooBig), options);
      expect(response.status).toBe(413);
      expect(await response.json()).toMatchObject({ error: { code: 'body_too_large' } });
    }
    const badUtf8 = await importRequest(cookie, new Uint8Array([34, 255, 34]));
    expect(badUtf8.status).toBe(400);
    expect(await badUtf8.json()).toMatchObject({ error: { code: 'invalid_json' } });
    const badJson = await importRequest(cookie, '{');
    expect(await badJson.json()).toMatchObject({ error: { code: 'invalid_json' } });
  });

  it('từ chối JSON lồng sâu và khoá lạ, chỉ báo vị trí thuộc schema', async () => {
    const { cookie } = await owner();
    const doc = await importDocument(cookie);
    for (const value of [
      '['.repeat(10000) + '0' + ']'.repeat(10000),
      JSON.stringify(doc).replace('{', '{"__proto__":{"marker":"private-field"},'),
      JSON.stringify(doc).replace('{', '{"constructor":"private-field",'),
      JSON.stringify(doc).replace('"zone"', '"private-field":"private-value","zone"'),
      JSON.stringify({ ...doc, weeks: Array<number>(100_000).fill(0) }),
    ]) {
      const response = await importRequest(cookie, value);
      expect(response.status).toBe(400);
      const raw = await response.text();
      expect(raw).not.toMatch(/private-field|private-value|__proto__|constructor/);
      const failure: unknown = JSON.parse(raw);
      expect(failure).toMatchObject({ error: { code: 'invalid_import' } });
      expect(PlanErrorDetailsSchema.parse(failure).issues?.length).toBeGreaterThan(0);
    }
  });

  it('dừng ở trần số nút trước khi kiểm từng bước sai', async () => {
    const { cookie } = await owner();
    const doc = await importDocument(cookie);
    const wrong = (count: number) => Array<number>(count).fill(0);
    for (const { steps, issue } of [
      // 27 × 7 × 24 bước sai: từng bài trong trần, cả plan vượt 3.000.
      {
        steps: wrong(24),
        issue: { path: ['weeks'], message: 'Mỗi plan tối đa 3.000 bước sau khi bung lặp.' },
      },
      {
        steps: [{ steps: wrong(23) }, { steps: wrong(23) }],
        issue: {
          path: ['weeks', 0, 'workouts', 0, 'steps'],
          message: 'Mỗi bài tối đa 24 nút, tính cả bước trong khối lặp.',
        },
      },
    ]) {
      const weeks = Array.from({ length: 27 }, () => ({ workouts: Array(7).fill({ steps }) }));
      const response = await importRequest(cookie, JSON.stringify({ ...doc, weeks }));
      expect(response.status).toBe(400);
      // Một lỗi duy nhất: Zod chưa chạy nên không báo từng bước sai hay trường còn thiếu.
      expect(PlanErrorDetailsSchema.parse(await response.json()).issues).toEqual([issue]);
    }
  });

  it('trả và lưu cảnh báo chạy dài mà vẫn cho kích hoạt', async () => {
    const { cookie } = await owner();
    const doc = await importDocument(cookie);
    const clean = await importPreview(cookie, doc);
    expect(clean).toMatchObject({ warnings: [] });
    const weekIndex = clean.plan.weeks.findIndex(
      ({ partial, workouts }) =>
        !partial && workouts.some(({ purpose }) => purpose === 'long_endurance'),
    );
    const shift = (kind: string, meters: number) => {
      const step = doc.weeks[weekIndex]?.workouts.find(
        (run) => run.kind === kind && run.steps.length === 1,
      )?.steps[0];
      if (!step || !('distance_m' in step)) throw new Error('Thiếu bài để dời km');
      step.distance_m += meters;
    };
    shift('long', 100);
    shift('easy', -100);
    const draft = await saveImport(cookie, doc);
    const warnings = [{ code: 'LONG_RUN_SHARE', weekIndex }];
    expect(draft).toMatchObject({ warnings, check: { approvable: true } });
    const response = await activate(cookie, draft, null);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'active', warnings });
  });

  it('lưu, thử lại cùng khoá, cách ly chủ và thay thế plan đang áp dụng', async () => {
    const [a, b] = await Promise.all([owner(), owner()]);
    const active = await save(a.cookie, 'Plan cũ');
    expect((await activate(a.cookie, active, null)).status).toBe(200);
    const doc = await importDocument(a.cookie);
    const key = crypto.randomUUID();
    const draft = await saveImport(a.cookie, doc, key);
    expect(draft).toMatchObject({
      kind: 'import',
      status: 'draft',
      request: doc,
      check: { approvable: true },
    });
    expect(await saveImport(a.cookie, doc, key)).toEqual(draft);
    expect((await request(root + '/' + draft.id, { cookie: b.cookie })).status).toBe(404);
    expect((await activate(b.cookie, draft, null)).status).toBe(404);
    expect((await activate(a.cookie, draft, active)).status).toBe(200);
    expect(await a.repo.plans.list(undefined)).toMatchObject({
      value: {
        active: { id: draft.id, kind: 'import' },
        items: [{ id: active.id, status: 'archived' }],
      },
    });
  });

  it('giữ nháp có Chặn dù sửa cờ approvable trong D1', async () => {
    const { cookie, repo } = await owner();
    const doc = await importDocument(cookie);
    doc.weeks.at(-1)!.workouts = [];
    const draft = await saveImport(cookie, doc);
    expect(draft.check.approvable).toBe(false);
    const initial = await activate(cookie, draft, null);
    expect(initial.status).toBe(409);
    expect(await initial.json()).toMatchObject({ error: { code: 'plan_blocked' } });
    await env.DB.prepare(
      "UPDATE plans SET validation = json_set(validation, '$.check.approvable', json('true')) WHERE id = ?",
    )
      .bind(draft.id)
      .run();
    const blocked = await activate(cookie, draft, null);
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ error: { code: 'plan_blocked' } });
    expect(await repo.plans.list(undefined)).toMatchObject({
      value: { active: null, items: [{ status: 'draft' }] },
    });
  });

  it.each([
    "UPDATE plans SET inputs_snapshot = json_replace(inputs_snapshot, '$.document.weeks[0].workouts[0].title', 'Bài khác') WHERE id = ?",
    "UPDATE plans SET validation = json_replace(validation, '$.request.weeks[0].workouts[0].title', 'Bài khác') WHERE id = ?",
    "UPDATE workouts SET title = 'Bài khác' WHERE plan_id = ? AND seq = 1",
  ])('V13 chặn dữ liệu đã bị đổi trong D1 %#', async (sql) => {
    const { cookie } = await owner();
    const draft = await saveImport(cookie, await importDocument(cookie));
    await env.DB.prepare(sql).bind(draft.id).run();
    const response = await activate(cookie, draft, null);
    expect(response.status).toBe(409);
    const failure: unknown = await response.json();
    expect(failure).toMatchObject({ error: { code: 'plan_blocked' } });
    expect(PlanErrorDetailsSchema.parse(failure).check?.results[12]).toMatchObject({
      code: 'V13',
      status: 'fail',
    });
  });

  it('kiểm lại V01 giữa preview, lưu và kích hoạt', async () => {
    const { cookie, repo } = await owner();
    const doc = await importDocument(cookie);
    const draft = await saveImport(cookie, doc);
    await repo.planProfile.saveItems(
      { pain: { confirmedOn: today, attemptId: otherAttempt, locations: {} } },
      'user',
    );
    const rejected = await importRequest(cookie, JSON.stringify(doc), {
      revision: draft.revision,
      key: crypto.randomUUID(),
    });
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toMatchObject({ error: { code: 'plan_inputs_unavailable' } });
    const blocked = await activate(cookie, draft, null);
    expect(blocked.status).toBe(409);
    expect(PlanErrorDetailsSchema.parse(await blocked.json()).check?.results[0]).toMatchObject({
      code: 'V01',
      status: 'fail',
    });
  });
});

const workoutPath = (plan: Pick<PlanDetail, 'id'>, workoutId: string) =>
  `${root}/${plan.id}/workouts/${workoutId}`;

/** Mở màn sửa của bài đầu tiên thoả điều kiện, kể từ tuần thứ `week`. */
async function openEditor(
  cookie: string,
  plan: PlanDetail,
  purpose: string,
  week = 0,
): Promise<WorkoutEditor> {
  const run = plan.plan.weeks
    .slice(week)
    .flatMap(({ workouts }) => workouts)
    .find((item) => item.purpose === purpose);
  const ref = plan.workouts.find(({ date }) => date === run?.date);
  if (!ref) throw new Error(`Thiếu bài ${purpose}`);
  const response = await request(workoutPath(plan, ref.id), { cookie });
  expect(response.status, await response.clone().text()).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  return WorkoutEditorSchema.parse(await response.json());
}

const easySteps = (meters: number): WorkoutEdit['steps'] => [{ zone: 'E', distance_m: meters }];
type Sent = {
  cookie?: string;
  origin?: string;
  revision?: string;
  db?: D1Database;
  worker?: typeof app;
};
function send(editor: WorkoutEditor, body: unknown, options: Sent, preview = false) {
  const path = workoutPath(editor.plan, editor.workoutId);
  return request(preview ? path + '/preview' : path, {
    revision: editor.plan.revision,
    ...options,
    body,
    ...(preview ? {} : { method: 'PATCH' as const }),
  });
}

async function readWorkouts(planId: string) {
  const { results } = await env.DB.prepare(
    'SELECT * FROM workouts WHERE plan_id = ? ORDER BY local_date',
  )
    .bind(planId)
    .all<Record<string, unknown>>();
  return results;
}

async function activePlan(cookie: string, name = 'Đang tập') {
  const response = await activate(cookie, await save(cookie, name), null);
  expect(response.status).toBe(200);
  return PlanDetailSchema.parse(await response.json());
}

async function ownerWithBenchmarkExpiringToday(race = form.race) {
  const fixture = await owner(race);
  const { benchmark } = await fixture.repo.planProfile.readItems();
  if (!benchmark) throw new Error('Thiếu mốc mẫu');
  const candidate = {
    ...benchmark.candidate,
    date: addDays(today, -BENCHMARK_RULES.maxAgeDays),
  };
  await fixture.repo.planProfile.saveItems({ benchmark: { ...benchmark, candidate } }, 'garmin');
  const worker = createApp({
    ...realDeps(),
    clock: { nowMs: () => Date.parse(now) + 86_400_000 },
  });
  return { ...fixture, worker, benchmark: { ...benchmark, candidate } };
}

describe('Sửa một bài qua Worker và D1', () => {
  it('T51: không nhắc pace theo mốc cũ khi plan Crazy chọn test lại', async () => {
    const race = { ...form.race, date: '2027-01-10' };
    const { cookie, worker } = await ownerWithBenchmarkExpiringToday(race);
    const preview = await request(`${root}/preview?attemptId=${attempt}`, {
      cookie,
      body: { kind: 'crazy', name: 'Test lại', benchmarkChoice: 'retest' },
    });
    expect(preview.status, await preview.clone().text()).toBe(200);
    const { request: input, revision } = PlanPreviewSchema.parse(await preview.json());
    const saved = await request(`${root}?attemptId=${attempt}`, {
      cookie,
      body: { ...input, revision, saveId: crypto.randomUUID() },
    });
    expect(saved.status, await saved.clone().text()).toBe(201);
    const active = await activate(cookie, PlanDetailSchema.parse(await saved.json()), null);
    expect(active.status, await active.clone().text()).toBe(200);
    const plan = PlanDetailSchema.parse(await active.json());
    expect(plan.plan.status).toBe('benchmark_pending');
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    const response = await request(workoutPath(plan, editor.workoutId), { cookie, worker });
    expect(response.status).toBe(200);
    expect(
      WorkoutEditorSchema.parse(await response.json()).expiredSnapshotBenchmarkAgeDays,
    ).toBeUndefined();
  });

  it('T51: V13 chặn sửa lịch active bị lệch dù V01 miễn mốc hết hạn', async () => {
    const { cookie, worker } = await ownerWithBenchmarkExpiringToday();
    const plan = await activePlan(cookie);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    await env.DB.prepare("UPDATE workouts SET title = 'Bài khác' WHERE id = ?")
      .bind(editor.workoutId)
      .run();
    for (const preview of [true, false]) {
      const response = await send(editor, editor.form, { cookie, worker }, preview);
      expect(response.status).toBe(409);
      const json: unknown = await response.json();
      expect(json).toMatchObject({ error: { code: 'plan_blocked' } });
      const body = PlanErrorDetailsSchema.parse(json);
      expect(body.check?.results.find(({ code }) => code === 'V13')?.status).toBe('fail');
      expect(body.check?.results.find(({ code }) => code === 'V01')).toMatchObject({
        status: 'pass',
        benchmarkAgeWaiverDays: BENCHMARK_RULES.maxAgeDays,
      });
    }
  });

  it.each(['đổi tên', 'sửa bước'])('T51: %s trên plan active sau khi mốc hết hạn', async (edit) => {
    const { cookie, worker, repo, benchmark } = await ownerWithBenchmarkExpiringToday();
    const plan = await activePlan(cookie);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    expect(editor.expiredSnapshotBenchmarkAgeDays).toBeUndefined();
    const expiredEditor = await request(workoutPath(plan, editor.workoutId), { cookie, worker });
    expect(
      WorkoutEditorSchema.parse(await expiredEditor.json()).expiredSnapshotBenchmarkAgeDays,
    ).toBe(BENCHMARK_RULES.maxAgeDays);
    if (edit === 'sửa bước') {
      await repo.planProfile.saveItems(
        { benchmark: { ...benchmark, candidate: { ...benchmark.candidate, timeS: 1100 } } },
        'garmin',
      );
    }
    const original = plan.plan.weeks
      .flatMap(({ workouts }) => workouts)
      .find(({ date }) => date === editor.form.date)!;
    const form =
      edit === 'đổi tên'
        ? { ...editor.form, title: 'Tên mới' }
        : { ...editor.form, steps: easySteps(4000) };
    const previewed = await send(editor, form, { cookie, worker }, true);
    expect(previewed.status, await previewed.clone().text()).toBe(200);
    const preview = PlanDetailSchema.parse(await previewed.json());
    expect(preview.check.approvable).toBe(true);
    expect(preview.check.results[0]).toMatchObject({
      status: 'pass',
      actual: 11,
      benchmarkAgeWaiverDays: BENCHMARK_RULES.maxAgeDays,
    });
    expect(preview.check.results[1]).toEqual(plan.check.results[1]);
    const response = await send(editor, form, { cookie, worker });
    expect(response.status, await response.clone().text()).toBe(200);
    const saved = PlanDetailSchema.parse(await response.json());
    expect(saved).toEqual(preview);
    const changed = saved.plan.weeks
      .flatMap(({ workouts }) => workouts)
      .find(({ date }) => date === editor.form.date);
    expect(changed).toMatchObject(edit === 'đổi tên' ? { title: 'Tên mới' } : { distanceM: 4000 });
    expect(changed?.segments[0]?.target).toEqual(original.segments[0]?.target);
  });

  it('T51: quá hạn vẫn chặn sửa và kích hoạt nháp, client không chọn được ngoại lệ', async () => {
    const { cookie, worker, repo } = await ownerWithBenchmarkExpiringToday();
    const draft = await save(cookie, 'Nháp có mốc');
    const editor = await openEditor(cookie, draft, 'aerobic_endurance', 1);
    const before = await repo.plans.get(draft.id);
    const form = { ...editor.form, title: 'Tên mới' };
    for (const preview of [true, false]) {
      const rejected = await send(editor, form, { cookie, worker }, preview);
      expect(rejected.status).toBe(409);
      expect(await rejected.json()).toMatchObject({ error: { code: 'plan_inputs_changed' } });
      expect(
        (
          await send(
            editor,
            { ...form, purpose: 'active_workout_edit' },
            { cookie, worker },
            preview,
          )
        ).status,
      ).toBe(400);
    }
    const activation = await request(`${root}/${draft.id}/activate`, {
      cookie,
      worker,
      revision: draft.revision,
      body: { expectedActive: null },
    });
    expect(activation.status).toBe(409);
    const failure = PlanErrorDetailsSchema.parse(await activation.json());
    expect(failure.check?.results[0]).toMatchObject({
      status: 'fail',
      violations: [{ reason: 'DATA_EXPIRED', item: 'benchmark' }],
    });
    expect(await repo.plans.get(draft.id)).toEqual(before);
  });

  it.each(['PAR-Q+ dương', 'thiếu mốc', 'mốc không hợp lệ'])(
    'T51: plan active vẫn bị chặn khi %s',
    async (reason) => {
      const { cookie, userId, worker, repo, benchmark } = await ownerWithBenchmarkExpiringToday();
      const plan = await activePlan(cookie);
      const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
      const before = await repo.plans.get(plan.id);
      if (reason === 'PAR-Q+ dương') {
        await repo.planProfile.saveItems(
          {
            parQ: {
              version: '2023',
              confirmedOn: today,
              answers: [true, false, false, false, false, false, false],
            },
          },
          'user',
        );
      } else if (reason === 'thiếu mốc') {
        await env.DB.prepare("DELETE FROM profile_items WHERE user_id = ? AND key = 'benchmark'")
          .bind(userId)
          .run();
      } else {
        await repo.planProfile.saveItems(
          { benchmark: { ...benchmark, candidate: { ...benchmark.candidate, gpsStable: false } } },
          'garmin',
        );
      }
      const response = await send(editor, { ...editor.form, title: 'Tên mới' }, { cookie, worker });
      expect(response.status).toBe(409);
      const body = await response.json();
      if (reason === 'PAR-Q+ dương') {
        expect(body).toMatchObject({ error: { code: 'plan_par_q_positive' } });
      } else {
        const rule = PlanErrorDetailsSchema.parse(body).check?.results[0];
        expect(rule).toMatchObject({
          status: 'fail',
          violations: [{ reason: 'DATA_MISSING', item: 'benchmark' }],
        });
        expect(rule?.benchmarkAgeWaiverDays).toBeUndefined();
      }
      expect(await repo.plans.get(plan.id)).toEqual(before);
    },
  );

  it('xem trước không ghi; lưu tính lại lịch, giữ ID bài và đọc lại được', async () => {
    const { cookie, repo } = await owner();
    const plan = await activePlan(cookie);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    expect(editor).toMatchObject({
      stepsEditable: true,
      form: { title: 'Chạy nhẹ', kind: 'easy' },
    });
    await env.DB.prepare("UPDATE workouts SET external_event_id = 'evt-1' WHERE id = ?")
      .bind(editor.workoutId)
      .run();
    const form: WorkoutEdit = { ...editor.form, title: 'Nhẹ quanh hồ', steps: easySteps(4000) };
    const before = await repo.plans.get(plan.id);

    const previewed = await send(editor, form, { cookie }, true);
    expect(previewed.status, await previewed.clone().text()).toBe(200);
    const preview = PlanDetailSchema.parse(await previewed.json());
    expect(preview.check).toMatchObject({ approvable: true });
    expect(preview.check.results).toHaveLength(15);
    expect(preview.warnings).toEqual(expect.any(Array));
    expect(await repo.plans.get(plan.id)).toEqual(before);

    const saved = await send(editor, form, { cookie });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const result = PlanDetailSchema.parse(await saved.json());
    expect(result).toEqual(preview);
    expect(result).toMatchObject({ id: plan.id, status: 'active', startDate: plan.startDate });
    expect(result.revision).not.toBe(plan.revision);
    expect(result.workouts).toEqual(plan.workouts);
    const reread = await request(`${root}/${plan.id}`, { cookie });
    expect(PlanDetailSchema.parse(await reread.json())).toEqual(result);
    const changed = result.plan.weeks
      .flatMap(({ workouts }) => workouts)
      .find(({ date }) => date === form.date);
    expect(changed).toMatchObject({ title: 'Nhẹ quanh hồ', distanceM: 4000 });
    const rows = await readWorkouts(plan.id);
    const row = rows.find(({ id }) => id === editor.workoutId);
    expect(row).toMatchObject({
      title: 'Nhẹ quanh hồ',
      planned_distance_m: 4000,
      planned_duration_s: changed?.durationS,
      external_event_id: 'evt-1',
      status: 'planned',
    });
    expect(JSON.parse(String(row?.trace))).toEqual(changed?.trace);
    expect(await openEditor(cookie, result, 'aerobic_endurance', 1)).toMatchObject({ form });
  });

  it('kiểm phiên, Origin, If-Match, body và cách ly chủ', async () => {
    const [a, b] = await Promise.all([owner(), owner()]);
    const plan = await activePlan(a.cookie);
    const editor = await openEditor(a.cookie, plan, 'aerobic_endurance', 1);
    const { form } = editor;
    const before = await a.repo.plans.get(plan.id);
    for (const preview of [true, false]) {
      const status = async (body: unknown, options: Sent) =>
        (await send(editor, body, options, preview)).status;
      expect(await status(form, {})).toBe(401);
      expect(await status(form, { cookie: a.cookie, origin: 'https://outside.test' })).toBe(403);
      expect(await status(form, { cookie: b.cookie })).toBe(404);
      expect(await status(form, { cookie: a.cookie, revision: 'f'.repeat(64) })).toBe(412);
      expect(await status(form, { cookie: a.cookie, revision: '' })).toBe(400);
      expect(await status('x'.repeat(17_000), { cookie: a.cookie })).toBe(413);
      for (const body of [
        null,
        { ...form, pace: '4:00' },
        { ...form, distanceM: 1 },
        { ...form, steps: [{ zone: 'E', distance_m: 5000, target: 'x' }] },
        { ...form, steps: Array.from({ length: 13 }, () => ({ repeat: 2, steps: form.steps })) },
        { ...form, title: 'Hai\ndòng' },
      ])
        expect(await status(body, { cookie: a.cookie })).toBe(400);
    }
    const path = workoutPath(plan, editor.workoutId);
    expect((await request(path)).status).toBe(401);
    expect((await request(path, { cookie: b.cookie })).status).toBe(404);
    // Bài của plan khác, cùng chủ.
    const other = await save(a.cookie, 'Bản nháp khác');
    const crossed = await request(workoutPath(other, editor.workoutId), { cookie: a.cookie });
    expect(await crossed.json()).toMatchObject({ error: { code: 'workout_not_found' } });
    expect(await a.repo.plans.get(plan.id)).toEqual(before);
  });

  it('từ chối lưu bài vi phạm gửi thẳng qua API và giữ lịch cũ', async () => {
    const { cookie, repo } = await owner();
    const plan = await activePlan(cookie);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    const before = await repo.plans.get(plan.id);
    for (const form of [
      { ...editor.form, steps: easySteps(40_000) },
      {
        ...editor.form,
        kind: 'tempo',
        steps: [...easySteps(2000), { zone: 'T', distance_m: 9000 }],
      },
    ]) {
      const previewed = await send(editor, form, { cookie }, true);
      expect(PlanDetailSchema.parse(await previewed.json()).check.approvable).toBe(false);
      const response = await send(editor, form, { cookie });
      expect(response.status).toBe(409);
      const failure: unknown = await response.json();
      expect(failure).toMatchObject({ error: { code: 'plan_blocked' } });
      const { check } = PlanErrorDetailsSchema.parse(failure);
      expect(check?.approvable).toBe(false);
      expect(check?.results[12]).toMatchObject({ code: 'V13', status: 'pass' });
    }
    const invalid = await send(
      editor,
      { ...editor.form, steps: [{ zone: 'I', distance_m: 100 }] },
      { cookie },
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: { code: 'invalid_edit' },
      issues: [{ path: ['steps', 0, 'zone'] }],
    });
    const nextWeek = await send(
      editor,
      { ...editor.form, date: plan.plan.weeks[2]!.endDate },
      { cookie },
    );
    expect(await nextWeek.json()).toMatchObject({
      error: { code: 'invalid_edit' },
      issues: [{ path: ['date'] }],
    });
    expect(await repo.plans.get(plan.id)).toEqual(before);
  });

  it('dời bài sang ngày trống trong tuần: đổi ngày, giữ ID và seq', async () => {
    const { cookie } = await owner();
    const doc = await importDocument(cookie);
    const days = doc.weeks[1]!.workouts;
    // Chừa trống một ngày có lịch rảnh.
    const [free] = days.splice(
      days.findIndex(({ kind }) => kind === 'easy'),
      1,
    );
    const plan = await saveImport(cookie, doc);
    expect(plan.check.approvable).toBe(true);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    const date = editor.dates.find(
      (day) => day !== editor.form.date && !editor.outsideScheduleDates.includes(day),
    );
    expect(date).toBeDefined();
    expect(PLAN_IMPORT_DAYS[(new Date(date!).getUTCDay() + 6) % 7]).toBe(free!.day);
    const order = async () =>
      (await readWorkouts(plan.id))
        .map(({ id, seq }) => ({ id, seq }))
        .sort((a, b) => Number(a.seq) - Number(b.seq));
    const before = await order();
    const saved = await send(editor, { ...editor.form, date }, { cookie });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const moved = PlanDetailSchema.parse(await saved.json());
    expect(moved.workouts.find((run) => run.date === date)?.id).toBe(editor.workoutId);
    expect(await order()).toEqual(before);
    const dates = (await readWorkouts(plan.id)).map(({ local_date }) => local_date);
    expect(dates).toEqual(
      moved.plan.weeks.flatMap(({ workouts }) => workouts.map((run) => run.date)),
    );
    expect((await activate(cookie, moved, null)).status).toBe(200);
  });

  it('không dời vào ngày đã có bài; ngày ngoài lịch rảnh dời được (T78)', async () => {
    const { cookie } = await owner();
    const plan = await activePlan(cookie);
    const { workouts, startDate } = plan.plan.weeks[1]!;
    const editor = await openEditor(cookie, plan, workouts[0]!.purpose, 1);
    // Mọi ngày trống của fixture đều ngoài lịch rảnh: dời được nhưng được đánh dấu.
    expect(editor.dates).toContain(workouts[0]!.date);
    expect(editor.outsideScheduleDates).toEqual(
      editor.dates.filter((day) => day !== workouts[0]!.date),
    );
    expect(editor.outsideScheduleDates).toContain(startDate);
    const taken = await send(editor, { ...editor.form, date: workouts[1]!.date }, { cookie });
    expect(await taken.json()).toMatchObject({ issues: [{ message: 'Ngày này đã có bài khác.' }] });
    const outside = await send(editor, { ...editor.form, date: startDate }, { cookie });
    if (outside.status === 409) {
      // Có thể vướng luật khác (V07), nhưng không vì V10.
      const { check } = PlanErrorDetailsSchema.parse(await outside.json());
      expect(check?.results.find(({ code }) => code === 'V10')?.status).toBe('pass');
    } else expect(outside.status, await outside.clone().text()).toBe(200);
  });

  it('lưu bản nháp đã sửa rồi kích hoạt, V13 phát hiện chỉ dẫn bị đổi', async () => {
    const { cookie, repo, userId } = await owner();
    const draft = await save(cookie, 'Nháp để sửa');
    const week = draft.plan.weeks[1]!;
    const editor = await openEditor(cookie, draft, week.workouts[0]!.purpose, 1);
    // Nháp tạo trước T21 có thể chưa lưu tiêu chí. V13 vẫn đọc và sửa được.
    await env.DB.prepare('UPDATE workouts SET criteria = NULL WHERE plan_id = ? AND user_id = ?')
      .bind(draft.id, userId)
      .run();
    const form = { ...editor.form, title: 'Đổi tên rồi kích hoạt' };
    const saved = await send(editor, form, { cookie });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const edited = PlanDetailSchema.parse(await saved.json());
    expect(edited.status).toBe('draft');
    const scored = await env.DB.prepare(
      'SELECT criteria FROM workouts WHERE id = ? AND user_id = ?',
    )
      .bind(editor.workoutId, userId)
      .first<{ criteria: string }>();
    expect(
      WorkoutCriteriaSchema.parse(JSON.parse(scored?.criteria ?? 'null') as unknown).items,
    ).not.toHaveLength(0);
    // Tiêu chí chấm tách khỏi nội dung so khớp của V13.
    await env.DB.prepare('UPDATE workouts SET criteria = NULL WHERE id = ? AND user_id = ?')
      .bind(editor.workoutId, userId)
      .run();
    expect((await activate(cookie, draft, null)).status).toBe(412);
    const active = await activate(cookie, edited, null);
    expect(active.status, await active.clone().text()).toBe(200);
    // Sửa tay chỉ dẫn trong D1: V13 phát hiện.
    await env.DB.prepare(
      "UPDATE plans SET status = 'draft', inputs_snapshot = json_replace(inputs_snapshot, '$.edits[0].title', 'Khác') WHERE id = ? AND user_id = ?",
    )
      .bind(draft.id, userId)
      .run();
    const blocked = await activate(cookie, edited, null);
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ error: { code: 'plan_blocked' } });
    const again = await send(
      { ...editor, plan: edited },
      { ...form, title: 'Sửa tiếp' },
      { cookie },
    );
    expect(await again.json()).toMatchObject({ error: { code: 'plan_blocked' } });
    expect(await repo.plans.list(undefined)).toMatchObject({ value: { active: null } });
  });

  it('bài nặng sửa nhẹ đi không giữ tuần chất lượng', async () => {
    const { cookie } = await owner();
    const plan = await activePlan(cookie);
    const week = plan.plan.weeks.findIndex(
      ({ qualityWeek, workouts }) =>
        qualityWeek && workouts.some(({ purpose }) => purpose === 'lactate_threshold'),
    );
    const editor = await openEditor(cookie, plan, 'lactate_threshold', week);
    const steps = editor.form.steps.map((step) =>
      'zone' in step && step.zone === 'T' ? { zone: 'T' as const, distance_m: 1 } : step,
    );
    const response = await send(editor, { ...editor.form, steps }, { cookie }, true);
    const result = PlanDetailSchema.parse(await response.json());
    expect(result.plan.weeks[week]!.qualityWeek).toBe(false);
    expect(result.plan.qualityWeeks).toBe(plan.plan.qualityWeeks - 1);
    expect(result.plan.goal!.targetTimeS).toBeGreaterThanOrEqual(plan.plan.goal!.targetTimeS);
  });

  it('khoá bài đã qua ngày và plan lưu trữ, giữ mốc lịch sử khi sửa giữa mùa', async () => {
    const { cookie, repo, userId } = await owner();
    const plan = await activePlan(cookie);
    const past = plan.workouts.filter(({ date }) => date < '2026-12-26');
    const future = await openEditor(cookie, plan, 'aerobic_endurance', 2);
    const laterDay = LocalDateSchema.parse('2026-12-26');
    const later = createPlansService(
      repo.plans,
      (attemptId, _time, guard) =>
        createProfileService(repo.planProfile, clock)
          .inspect(attemptId, undefined, guard)
          .then(async (profile) => ({
            ...profile,
            today: laterDay,
            sourceRevision: await repo.plans.sourceRevision(laterDay),
          })),
      () => laterDay,
      userId,
    );
    for (const { id } of past)
      expect(await later.workoutEditor(plan.id, id)).toMatchObject({
        error: { code: 'workout_past' },
      });
    const before = await readWorkouts(plan.id);
    const first = past[0]!;
    expect(
      await later.saveWorkout(plan.id, first.id, plan.revision, {
        ...future.form,
        date: first.date,
      }),
    ).toMatchObject({ error: { code: 'workout_past' } });
    const saved = await later.saveWorkout(plan.id, future.workoutId, plan.revision, {
      ...future.form,
      steps: easySteps(4000),
    });
    if (!saved.ok) throw new Error(JSON.stringify(saved.error));
    expect(saved.value.startDate).toBe(today);
    const content = (rows: Record<string, unknown>[]) =>
      rows
        .filter(({ local_date }) => String(local_date) < laterDay)
        .map((row) => ({ ...row, trace: undefined }));
    expect(content(await readWorkouts(plan.id))).toEqual(content(before));

    const next = await save(cookie, 'Plan mới');
    expect((await activate(cookie, next, saved.value)).status).toBe(200);
    const archived = await request(workoutPath(plan, future.workoutId), { cookie });
    expect(archived.status).toBe(409);
    expect(await archived.json()).toMatchObject({ error: { code: 'plan_archived' } });
  });

  it('kiểm V01 và PAR-Q của hồ sơ hiện tại trước khi ghi', async () => {
    const { cookie, repo } = await owner();
    const plan = await activePlan(cookie);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    const form = { ...editor.form, steps: easySteps(4000) };
    const before = await repo.plans.get(plan.id);
    await repo.planProfile.saveItems(
      { pain: { confirmedOn: today, attemptId: otherAttempt, locations: {} } },
      'user',
    );
    const blocked = await send(editor, form, { cookie });
    expect(blocked.status).toBe(409);
    expect(PlanErrorDetailsSchema.parse(await blocked.json()).check?.results[0]).toMatchObject({
      code: 'V01',
      status: 'fail',
    });
    await repo.planProfile.saveItems(
      {
        pain: { confirmedOn: today, attemptId: attempt, locations: {} },
        parQ: {
          version: '2023',
          answers: [true, false, false, false, false, false, false],
          confirmedOn: today,
        },
      },
      'user',
    );
    for (const preview of [true, false]) {
      const unsafe = await send(editor, form, { cookie }, preview);
      expect(unsafe.status).toBe(409);
      expect(await unsafe.json()).toMatchObject({ error: { code: 'plan_par_q_positive' } });
    }
    expect(await repo.plans.get(plan.id)).toEqual(before);
  });

  it('bản nháp có hồ sơ đã đổi thì phải xem lại, không sửa tiếp', async () => {
    const { cookie, repo } = await owner();
    const draft = await save(cookie, 'Nháp cũ');
    const editor = await openEditor(cookie, draft, 'aerobic_endurance', 1);
    await repo.planProfile.saveItems(
      { availability: { ...form.availability, longRunWeekday: 6, confirmedOn: today } },
      'user',
    );
    const response = await send(editor, editor.form, { cookie });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'plan_inputs_changed' } });
  });

  it('sửa lịch import và Crazy qua cùng cổng', async () => {
    const { cookie } = await owner();
    const imported = await saveImport(cookie, await importDocument(cookie));
    const editor = await openEditor(cookie, imported, 'aerobic_endurance', 1);
    expect(editor.form.title).toBe('Bài nhập thử');
    const saved = await send(editor, { ...editor.form, title: 'Bài nhập đã sửa' }, { cookie });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const edited = PlanDetailSchema.parse(await saved.json());
    expect(edited.plan.goal).toEqual(imported.plan.goal);
    expect((await activate(cookie, edited, null)).status).toBe(200);

    const near = await owner({ ...form.race, date: '2027-01-10' });
    const crazy = await save(near.cookie, 'Race gần', 'crazy');
    const run = await openEditor(near.cookie, crazy, 'aerobic_endurance');
    const changed = await send(run, { ...run.form, title: 'Nhẹ' }, { cookie: near.cookie });
    expect(changed.status, await changed.clone().text()).toBe(200);
    expect(
      (await activate(near.cookie, PlanDetailSchema.parse(await changed.json()), null)).status,
    ).toBe(200);
  });

  it.each(['sửa cùng lúc', 'kích hoạt cùng lúc'])(
    'chỉ một thao tác thành công khi cả hai đã kiểm: %s',
    async (kind) => {
      const { cookie, repo, userId } = await owner();
      const draft = await save(cookie, 'Tranh chấp');
      const editor = await openEditor(cookie, draft, 'aerobic_endurance', 1);
      let reached = 0;
      let release!: () => void;
      const barrier = new Promise<void>((resolve) => {
        release = resolve;
      });
      async function meet<T>(write: () => Promise<T>) {
        reached++;
        if (reached === 2) release();
        await barrier;
        return write();
      }
      const service = createPlansService(
        {
          ...repo.plans,
          update: (input) => meet(() => repo.plans.update(input)),
          activate: (input) => meet(() => repo.plans.activate(input)),
        },
        createProfileService(repo.planProfile, clock).inspect,
        () => today,
        userId,
      );
      const save4 = (meters: number) =>
        service.saveWorkout(draft.id, editor.workoutId, draft.revision, {
          ...editor.form,
          steps: easySteps(meters),
        });
      const results = await Promise.all([
        save4(4000),
        kind === 'sửa cùng lúc' ? save4(3500) : service.activate(draft.id, draft.revision, null),
      ]);
      const winners = results.filter(({ ok }) => ok);
      expect(winners).toHaveLength(1);
      const loser = results.find(({ ok }) => !ok);
      expect(['stale_revision', 'plan_conflict']).toContain(loser && !loser.ok && loser.error.code);
      const state = await service.get(draft.id);
      const winner = winners[0]!;
      if (!winner.ok) throw new Error('Thiếu kết quả');
      expect(state).toEqual({ ok: true, value: winner.value });
      const meters = winner.value.plan.weeks
        .flatMap(({ workouts }) => workouts)
        .map(({ distanceM }) => distanceM);
      expect((await readWorkouts(draft.id)).map((row) => row.planned_distance_m)).toEqual(meters);
    },
  );

  it('rollback khi câu ghi bài lỗi sau câu ghi plan', async () => {
    const { cookie, repo } = await owner();
    const plan = await activePlan(cookie);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    const form = { ...editor.form, steps: easySteps(4000) };
    const before = await repo.plans.get(plan.id);
    const db = failWrite(
      (queries) => queries[0]?.startsWith('update "plans"') ?? false,
      'rollback',
    );
    expect((await send(editor, form, { cookie, db })).status).toBe(500);
    expect(await repo.plans.get(plan.id)).toEqual(before);
    expect((await send(editor, form, { cookie })).status).toBe(200);
  });

  it('không ghi khi hồ sơ đổi ngay trước batch', async () => {
    const { cookie, repo, userId } = await owner();
    const plan = await activePlan(cookie);
    const editor = await openEditor(cookie, plan, 'aerobic_endurance', 1);
    const before = await repo.plans.get(plan.id);
    const service = createPlansService(
      {
        ...repo.plans,
        async update(input) {
          await repo.planProfile.saveItems(
            { pain: { confirmedOn: today, attemptId: otherAttempt, locations: {} } },
            'user',
          );
          return repo.plans.update(input);
        },
      },
      createProfileService(repo.planProfile, clock).inspect,
      () => today,
      userId,
    );
    expect(
      await service.saveWorkout(plan.id, editor.workoutId, plan.revision, {
        ...editor.form,
        steps: easySteps(4000),
      }),
    ).toMatchObject({ error: { code: 'plan_inputs_changed' } });
    expect(await repo.plans.get(plan.id)).toEqual(before);
  });
});

describe('Gửi bài lên intervals.icu sau khi lịch đổi (T18)', () => {
  it('kích hoạt thì gửi 14 ngày tới; sửa bài thì sự kiện đổi theo, không tạo bài trùng', async () => {
    await resetAllUsers(env.DB);
    const { cookie } = await owner();
    const draft = await save(cookie, 'Plan gửi bài');
    const intervals = fakeIntervals();
    const worker = createApp({ ...realDeps(), clock, fetcher: intervals.fetcher });
    async function call(path: string, method: string, revision: string, body: unknown) {
      const ctx = createExecutionContext();
      const response = await worker.request(
        url(path),
        {
          method,
          headers: {
            Origin: ORIGIN,
            Cookie: cookie,
            'Content-Type': 'application/json',
            'If-Match': `"${revision}"`,
          },
          body: JSON.stringify(body),
        },
        fakeEnv({ DB: env.DB, INTERVALS_API_KEY: 'khoa-thu-khong-phai-that' }),
        ctx,
      );
      expect(response.status, await response.clone().text()).toBe(200);
      await waitOnExecutionContext(ctx);
      return PlanDetailSchema.parse(await response.json());
    }

    const plan = await call(`${root}/${draft.id}/activate`, 'POST', draft.revision, {
      expectedActive: null,
    });
    const due = plan.workouts.filter(({ date }) => date <= addDays(today, 13));
    expect(due.length).toBeGreaterThan(0);
    expect([...intervals.events.keys()].sort()).toEqual(due.map(({ id }) => id).sort());
    for (const event of intervals.events.values())
      expect(event.description).toMatch(/^- Vùng E \d+mtr \d:\d\d-\d:\d\d\/km Pace/);

    const { id } = due[0]!;
    const before = intervals.events.get(id)!;
    const editor = WorkoutEditorSchema.parse(
      await (await request(`${root}/${plan.id}/workouts/${id}`, { cookie })).json(),
    );
    const path = `${root}/${plan.id}/workouts/${id}`;
    await call(path + '/preview', 'POST', plan.revision, { ...editor.form, title: 'Chỉ xem' });
    expect(intervals.events.get(id)).toEqual(before);
    await call(path, 'PATCH', plan.revision, { ...editor.form, title: 'Tên đã sửa' });
    expect(intervals.events.get(id)).toMatchObject({
      id: before.id,
      // T74: tên trên lịch kèm tên plan và from0.
      name: expect.stringMatching(/^Tên đã sửa · .+ · from0$/) as unknown,
    });
    expect(intervals.events.size).toBe(due.length);
  });
});

describe('Đổi lịch tuần qua Worker và D1 (T19)', () => {
  const weekPath = (plan: Pick<PlanDetail, 'id'>, weekStart: string) =>
    `${root}/${plan.id}/weeks/${weekStart}`;

  async function openWeek(cookie: string, plan: PlanDetail, index = 1) {
    const { startDate } = plan.plan.weeks[index]!;
    const response = await request(weekPath(plan, startDate), { cookie });
    expect(response.status, await response.clone().text()).toBe(200);
    return WeekEditorSchema.parse(await response.json());
  }

  function sendWeek(
    plan: PlanDetail,
    weekStart: string,
    body: unknown,
    options: Sent,
    preview = false,
  ) {
    const path = weekPath(plan, weekStart);
    return request(preview ? path + '/preview' : path, {
      revision: plan.revision,
      ...options,
      body,
      ...(preview ? {} : { method: 'PATCH' as const }),
    });
  }

  /** Cặp bài đầu tiên trong tuần mà đổi chỗ vẫn đạt mọi quy tắc Chặn. */
  async function approvableSwap(cookie: string, plan: PlanDetail, weekStart: string) {
    const editor = await openWeek(cookie, plan);
    const runs = editor.days.flatMap(({ date, workout }) =>
      workout && !workout.locked ? [{ id: workout.id, date }] : [],
    );
    for (const [i, a] of runs.entries())
      for (const b of runs.slice(i + 1)) {
        const moves = [
          { workoutId: a.id, date: b.date },
          { workoutId: b.id, date: a.date },
        ];
        const preview = await sendWeek(plan, weekStart, { moves }, { cookie }, true);
        if (preview.status !== 200) continue;
        if (PlanDetailSchema.parse(await preview.json()).check.approvable) return { a, b, moves };
      }
    throw new Error('Không có cặp bài đổi chỗ được');
  }

  it('trả các ngày của tuần, kiểm phiên và cách ly chủ', async () => {
    const { cookie } = await owner();
    const plan = await activePlan(cookie);
    const editor = await openWeek(cookie, plan);
    const week = plan.plan.weeks[1]!;
    expect(editor.weekNumber).toBe(2);
    expect(editor.days[0]?.date).toBe(week.startDate);
    const ids = editor.days.flatMap(({ workout }) => (workout ? [workout.id] : []));
    expect(ids).toEqual(
      week.workouts.map(({ date }) => plan.workouts.find((run) => run.date === date)!.id),
    );
    expect((await request(weekPath(plan, week.startDate))).status).toBe(401);
    const other = await owner();
    expect((await request(weekPath(plan, week.startDate), { cookie: other.cookie })).status).toBe(
      404,
    );
    expect((await request(weekPath(plan, '2020-01-06'), { cookie })).status).toBe(404);
    expect((await request(weekPath(plan, 'abc'), { cookie })).status).toBe(404);
  });

  it('đổi chỗ hai bài: xem trước không ghi, lưu giữ ID và đánh dấu gửi lại', async () => {
    const { cookie } = await owner();
    const plan = await activePlan(cookie);
    const { startDate } = plan.plan.weeks[1]!;
    const before = await readWorkouts(plan.id);
    const { a, b, moves } = await approvableSwap(cookie, plan, startDate);
    expect(await readWorkouts(plan.id)).toEqual(before);
    const saved = await sendWeek(plan, startDate, { moves }, { cookie });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const moved = PlanDetailSchema.parse(await saved.json());
    expect(moved.revision).not.toBe(plan.revision);
    expect(moved.workouts.find(({ id }) => id === a.id)?.date).toBe(b.date);
    expect(moved.workouts.find(({ id }) => id === b.id)?.date).toBe(a.date);
    const rows = await readWorkouts(plan.id);
    expect(rows.find(({ id }) => id === a.id)?.local_date).toBe(b.date);
    // Lịch cũ đã đổi revision nên gửi lại với revision cũ bị từ chối.
    expect((await sendWeek(plan, startDate, { moves }, { cookie })).status).toBe(412);
  });

  it('từ chối body sai, bài ngoài tuần, If-Match thiếu và Origin lạ', async () => {
    const { cookie } = await owner();
    const plan = await activePlan(cookie);
    const [week1, week2] = plan.plan.weeks.slice(1, 3);
    const id = (date: string) => plan.workouts.find((run) => run.date === date)!.id;
    const a = week1!.workouts[0]!;
    const far = week2!.workouts[0]!;
    const dup = {
      moves: [
        { workoutId: id(a.date), date: a.date },
        { workoutId: id(a.date), date: far.date },
      ],
    };
    expect((await sendWeek(plan, week1!.startDate, dup, { cookie })).status).toBe(400);
    expect((await sendWeek(plan, week1!.startDate, { moves: [], x: 1 }, { cookie })).status).toBe(
      400,
    );
    const outside = await sendWeek(
      plan,
      week1!.startDate,
      { moves: [{ workoutId: id(far.date), date: a.date }] },
      { cookie },
    );
    // Bài thuộc tuần khác: không có trong tuần này.
    expect(outside.status).toBe(404);
    const intoNext = await sendWeek(
      plan,
      week1!.startDate,
      { moves: [{ workoutId: id(a.date), date: addDays(week1!.endDate, 1) }] },
      { cookie },
    );
    expect(intoNext.status).toBe(400);
    const moves = { moves: [{ workoutId: id(a.date), date: a.date }] };
    expect((await sendWeek(plan, week1!.startDate, moves, { cookie, revision: '' })).status).toBe(
      400,
    );
    expect(
      (await sendWeek(plan, week1!.startDate, moves, { cookie, origin: 'https://evil.example' }))
        .status,
    ).toBe(403);
    expect(await readWorkouts(plan.id)).toHaveLength(
      plan.plan.weeks.reduce((n, { workouts }) => n + workouts.length, 0),
    );
  });

  it('dời sang ngày ngoài lịch tập thì lưu được (T78)', async () => {
    const { cookie } = await owner();
    const plan = await activePlan(cookie);
    const week = plan.plan.weeks[1]!;
    const editor = await openWeek(cookie, plan);
    const easy = (date: string) => week.workouts.find((run) => run.date === date)?.hard === false;
    const run = editor.days.find(({ workout, date }) => workout && !workout.locked && easy(date))!;
    const offDay = editor.days.find(
      ({ outsideSchedule, reason, workout, period }) =>
        outsideSchedule && reason === null && !workout && period === run.period,
    );
    expect(offDay).toBeDefined();
    const saved = await sendWeek(
      plan,
      week.startDate,
      { moves: [{ workoutId: run.workout!.id, date: offDay!.date }] },
      { cookie },
    );
    expect(saved.status).toBe(200);
    expect((await readWorkouts(plan.id)).map((row) => row.local_date)).toContain(offDay!.date);
  });

  it('vi phạm quy tắc Chặn thì không ghi', async () => {
    const { cookie } = await owner();
    const plan = await activePlan(cookie);
    // Dời một bài nặng sát một bài nặng khác: V07 (48 giờ) chặn.
    let found:
      | { week: (typeof plan.plan.weeks)[number]; from: string; workoutId: string; to: string }
      | undefined;
    for (let index = 0; index < plan.plan.weeks.length && !found; index++) {
      const week = plan.plan.weeks[index]!;
      const hard = week.workouts.filter((run) => run.hard).map(({ date }) => date);
      if (hard.length < 2) continue;
      const editor = await openWeek(cookie, plan, index);
      for (const from of editor.days) {
        if (!from.workout || from.workout.locked || !hard.includes(from.date)) continue;
        const to = editor.days.find(
          ({ date, workout, reason, period }) =>
            !workout &&
            reason === null &&
            period === from.period &&
            hard.some((other) => other !== from.date && Math.abs(daysBetween(other, date)) === 1),
        );
        if (to) {
          found = { week, from: from.date, workoutId: from.workout.id, to: to.date };
          break;
        }
      }
    }
    expect(found).toBeDefined();
    const { week, workoutId, to } = found!;
    const before = await readWorkouts(plan.id);
    const blocked = await sendWeek(
      plan,
      week.startDate,
      { moves: [{ workoutId, date: to }] },
      { cookie },
    );
    expect(blocked.status).toBe(409);
    const { check } = PlanErrorDetailsSchema.parse(await blocked.json());
    expect(check?.results.find(({ code }) => code === 'V07')?.status).toBe('fail');
    expect(await readWorkouts(plan.id)).toEqual(before);
  });
});

describe('GET /api/insights (T27)', () => {
  it('cần phiên, không cache và chỉ đọc dữ liệu của chủ phiên', async () => {
    const denied = await request('/api/insights');
    expect(denied.status).toBe(401);
    expect(denied.headers.get('Cache-Control')).toBe('no-store');

    const { cookie, repo } = await owner();
    for (let offset = 1; offset <= 7; offset++) {
      await repo.healthDaily.upsert({
        localDate: addDays(today, -offset),
        restingHr: 50,
        hrvMs: 60,
        sleepDurationS: 7 * 3600,
        sleepScore: null,
        source: 'garmin',
      });
    }
    const current = await save(cookie, 'Đang dùng');
    expect((await activate(cookie, current, null)).status).toBe(200);

    const response = await request('/api/insights', { cookie });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = InsightsSchema.parse(await response.json());
    expect(body.today).toBe(today);
    expect(body.health.restingHr.last7).toEqual({ mean: 50, days: 7 });
    expect(body.health.hrvMs.last7).toEqual({ mean: 60, days: 7 });
    expect(body.load.ratio).not.toBeNull();
    // Mốc 5K của dữ liệu mẫu: dự đoán có đủ bốn cự ly, marathon theo Model 1.
    expect(body.predictions?.benchmark.distanceM).toBe(5000);
    expect(body.predictions?.items.map(({ distanceM }) => distanceM)).toEqual([
      5000, 10000, 21097.5, 42195,
    ]);
    expect(body.predictions?.items[3]).toMatchObject({ method: 'marathon_model_1' });
    expect(body.predictionsHidden).toBeNull();
    const due = current.workouts.filter(({ date }) => date <= today).length;
    expect(body.review).toMatchObject({
      plan: { id: current.id, name: 'Đang dùng' },
      from: current.startDate,
      plannedWorkouts: due,
      matchedWorkouts: 0,
    });

    const other = await owner();
    const empty = InsightsSchema.parse(
      await (await request('/api/insights', { cookie: other.cookie })).json(),
    );
    expect(empty.review).toBeNull();
    expect(empty.health.restingHr.last7).toBeNull();
  });

  it('PAR-Q+ dương thì ẩn dự đoán thành tích', async () => {
    const { cookie } = await owner();
    const patched = await request(`/api/profile?attemptId=${attempt}`, {
      cookie,
      method: 'PATCH',
      body: {
        ...form,
        parQ: { version: '2023', answers: [true, ...Array<boolean>(6).fill(false)] },
      },
    });
    expect(patched.status, await patched.clone().text()).toBe(200);
    const body = InsightsSchema.parse(await (await request('/api/insights', { cookie })).json());
    expect(body.predictionsHidden).toBe('par_q');
    expect(body.predictions).toBeNull();
  });

  it('màn Hôm nay: bài hôm nay và tuần lịch từ plan đang áp dụng (T25)', async () => {
    expect((await request('/api/insights/today')).status).toBe(401);
    const { cookie, repo } = await owner();
    await repo.healthDaily.upsert({
      localDate: today,
      restingHr: 52,
      hrvMs: 44,
      sleepDurationS: 6 * 3600,
      sleepScore: null,
      source: 'garmin',
    });
    const none = TodayOverviewSchema.parse(
      await (await request('/api/insights/today', { cookie })).json(),
    );
    expect(none).toMatchObject({ today, plan: null, workout: null });
    expect(none.signals.hrvMs).toEqual({
      last: 44,
      avg7: null,
      series: [...Array.from({ length: 13 }, () => null), 44],
    });

    const current = await save(cookie, 'Đang dùng');
    expect((await activate(cookie, current, null)).status).toBe(200);
    const response = await request('/api/insights/today', { cookie });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = TodayOverviewSchema.parse(await response.json());
    expect(body.plan).toMatchObject({ id: current.id, name: 'Đang dùng', week: { number: 1 } });
    const planned = current.workouts.some(({ date }) => date === today);
    expect(body.workout !== null).toBe(planned);
    expect(body.week.days[3]?.date).toBe(today); // 17/12/2026 là thứ Năm.

    const other = await owner();
    const isolated = TodayOverviewSchema.parse(
      await (await request('/api/insights/today', { cookie: other.cookie })).json(),
    );
    expect(isolated).toMatchObject({ plan: null, workout: null });
    expect(isolated.signals.hrvMs).toEqual({
      last: null,
      avg7: null,
      series: Array.from({ length: 14 }, () => null),
    });
    expect(isolated.signals.restingHr.last).toBeNull();
  });
});
