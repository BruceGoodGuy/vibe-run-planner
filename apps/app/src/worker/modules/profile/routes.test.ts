import {
  CrazyPreviewResponseSchema,
  LocalDateSchema,
  PlanCheckDraftSchema,
  PlanReadinessBlockedSchema,
  ProfilePlanDataSchema,
  type NewActivity,
  type PlanReadinessResult,
} from '@run-planner/contracts';
import { createRepos } from '@run-planner/db';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, realDeps } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';
import { createProfileService } from './service';

const now = '2026-12-20T17:30:00.000Z'; // 00:30 Thứ Hai 21/12 tại Việt Nam.
const clock = { nowMs: () => Date.parse(now) };
const app = createApp({ ...realDeps(), clock });
const date = (value: string) => LocalDateSchema.parse(value);
const planData = '/api/profile/plan-data';
const profile = '/api/profile';
const standard = '/api/plan-check/draft';
const crazy = '/api/plans/crazy/preview';
const attempt = 'fc4f3ee3-aa36-40a0-8706-2a5bd743cf17';
const nextAttempt = '0bf36aee-a16c-48c0-91ae-54eb1a02bdec';
const deps = { now: () => now, newId: () => crypto.randomUUID() };
const repos = createRepos(env.DB, deps);
const form = {
  race: { distanceM: 21097.5, date: '2027-03-14', startTime: '05:30', elevationGainM: 30 },
  availability: {
    days: [2, 3, 4, 6, 7].map((weekday) => ({ weekday, maxMinutes: 120 })),
    longRunWeekday: 7,
  },
  gym: { legWeekdays: [], upperWeekdays: [1] },
  pain: { locations: {} },
  injuries: { entries: [] },
  parQ: { version: '2023', answers: [false, false, false, false, false, false, false] },
};

async function user() {
  const owner = await repos.authLookup.createUser('Penn');
  const repo = repos.forUser(owner.id);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const idHash = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  await repo.sessions.create({ idHash, expiresAt: '2027-01-01T00:00:00.000Z', deviceLabel: null });
  return { id: owner.id, repo, cookie: `__Host-session=${raw}` };
}

function request(
  path: string,
  opts: {
    cookie?: string;
    method?: string;
    body?: string;
    origin?: string;
    attemptId?: string;
  } = {},
) {
  const { cookie, method = 'GET', body, origin = ORIGIN, attemptId } = opts;
  const headers = new Headers({ Origin: origin, 'Content-Type': 'application/json' });
  if (cookie) headers.set('Cookie', cookie);
  const query = attemptId ? `?attemptId=${attemptId}` : '';
  return app.request(url(path + query), { method, headers, body }, fakeEnv({ DB: env.DB }));
}

function patch(cookie: string, body: unknown, attemptId = attempt) {
  return request(profile, { cookie, attemptId, method: 'PATCH', body: JSON.stringify(body) });
}

async function readiness(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  return ProfilePlanDataSchema.parse(await response.json());
}

const item = (result: PlanReadinessResult, code: string) =>
  result.requiredItems.find((entry) => entry.code === code);

async function activity(
  repo: Awaited<ReturnType<typeof user>>['repo'],
  day: string,
  overrides: Partial<NewActivity> = {},
) {
  const result = await repo.activities.upsert({
    source: 'garmin',
    sourceActivityId: crypto.randomUUID(),
    startAt: `${day}T01:00:00.000Z`,
    localDate: date(day),
    sport: 'running',
    name: null,
    durationS: 1265,
    distanceM: 5000,
    elevationGainM: 10,
    avgHr: null,
    maxHr: null,
    fitObjectKey: null,
    shoeId: null,
    metrics: null,
    metricsVersion: null,
    laps: [],
    ...overrides,
  });
  if (!result.ok) throw new Error(result.error);
  return result.value.id;
}

describe('API dữ liệu lập plan trên D1', () => {
  it('yêu cầu phiên và Origin cùng nguồn trước khi ghi', async () => {
    const anonymousGet = await request(planData);
    expect(anonymousGet.status).toBe(401);
    expect(anonymousGet.headers.get('Cache-Control')).toBe('no-store');
    expect((await request(profile, { method: 'PATCH', body: '{}' })).status).toBe(401);
    const { cookie } = await user();
    const denied = await request(profile, {
      cookie,
      method: 'PATCH',
      origin: 'https://outside.test',
      body: JSON.stringify(form),
    });
    expect(denied.status).toBe(403);
    expect(denied.headers.get('Cache-Control')).toBe('no-store');
    expect(item(await readiness(await request(planData, { cookie })), 'race')?.status).toBe(
      'missing',
    );
  });

  it('chặn JSON sai, trường do server gán, lượt sai và body quá cỡ', async () => {
    const { cookie } = await user();
    const malformed = await request(profile, { cookie, method: 'PATCH', body: '{' });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ error: { code: 'invalid_body' } });
    expect((await patch(cookie, { gym: { ...form.gym, source: 'garmin' } })).status).toBe(400);
    expect((await patch(cookie, { pain: form.pain }, '')).status).toBe(400);
    expect(await (await patch(cookie, form, 'bad')).json()).toMatchObject({
      error: { code: 'invalid_attempt_id' },
    });
    const tooLarge = await patch(cookie, { pain: { locations: { ['x'.repeat(16 * 1024)]: 1 } } });
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toMatchObject({ error: { code: 'payload_too_large' } });
    expect(tooLarge.headers.get('Cache-Control')).toBe('no-store');
  });

  it.each([
    [
      'điểm đau',
      (count: number) => ({
        pain: {
          locations: Object.fromEntries(
            Array.from({ length: count }, (_, i) => [`Vị trí ${i}`, 1]),
          ),
        },
      }),
    ],
    [
      'chấn thương',
      (count: number) => ({
        injuries: {
          entries: Array.from({ length: count }, (_, i) => ({
            date: '2026-12-20',
            location: `Vị trí ${i}`,
          })),
        },
      }),
    ],
  ] as const)('giới hạn tối đa 20 mục %s', async (_kind, body) => {
    const { cookie } = await user();
    expect((await patch(cookie, body(20))).status).toBe(200);
    const excess = await patch(cookie, body(21));
    expect(excess.status).toBe(400);
    expect(await excess.json()).toMatchObject({ error: { code: 'invalid_body' } });
  });

  it('đếm khoá vị trí đau trước khi bỏ khoảng trắng', async () => {
    const { cookie } = await user();
    const locations = Object.fromEntries(
      Array.from({ length: 21 }, (_, i) => [`Gối trái${' '.repeat(i)}`, 1]),
    );
    expect((await patch(cookie, { pain: { locations } })).status).toBe(400);
  });

  it('ghi và đọc lại form đúng ngày địa phương, cô lập hai chủ, hết hạn theo lượt', async () => {
    const [a, b] = await Promise.all([user(), user()]);
    const saved = await readiness(await patch(a.cookie, form));
    expect(saved.saved).toEqual({
      race: { ...form.race, confirmedOn: '2026-12-21' },
      availability: { ...form.availability, confirmedOn: '2026-12-21' },
      gym: { ...form.gym, confirmedOn: '2026-12-21', source: 'penn' },
      parQ: { ...form.parQ, confirmedOn: '2026-12-21' },
    });
    for (const code of ['race', 'availability', 'gym', 'pain', 'injury', 'par_q']) {
      expect(item(saved, code)).toMatchObject({
        status: 'ok',
        source: 'penn',
        observedAt: '2026-12-21',
      });
    }
    expect(
      await readiness(await request(planData, { cookie: a.cookie, attemptId: attempt })),
    ).toEqual(saved);
    expect(await a.repo.planProfile.readItems()).toMatchObject({
      race: form.race,
      availability: form.availability,
      pain: form.pain,
      injuries: form.injuries,
      parQ: form.parQ,
    });
    const otherOwner = await readiness(
      await request(planData, { cookie: b.cookie, attemptId: attempt }),
    );
    expect(otherOwner.requiredItems.every(({ status }) => status === 'missing')).toBe(true);
    expect(otherOwner.saved).toEqual({});
    for (const attemptId of [nextAttempt, undefined]) {
      const another = await readiness(await request(planData, { cookie: a.cookie, attemptId }));
      expect(item(another, 'pain')?.status).toBe('expired');
      expect(item(another, 'injury')?.status).toBe('expired');
      expect(item(another, 'gym')?.status).toBe('ok');
      expect(another.saved).toEqual(saved.saved);
    }
    const refreshed = await readiness(
      await patch(a.cookie, { pain: form.pain, injuries: form.injuries }, nextAttempt),
    );
    expect(item(refreshed, 'pain')?.status).toBe('ok');
    expect(item(refreshed, 'injury')?.status).toBe('ok');
    expect(
      item(
        await readiness(await request(planData, { cookie: a.cookie, attemptId: attempt })),
        'pain',
      )?.status,
    ).toBe('expired');
  });

  it('coi JSON hỏng hoặc sai schema là thiếu và giữ các mục hợp lệ', async () => {
    const { id, cookie } = await user();
    await readiness(await patch(cookie, form));
    for (const [key, value] of [
      ['race', '{'],
      ['gym', '{"upperWeekdays":"sai"}'],
    ]) {
      await env.DB.prepare('UPDATE profile_items SET value = ? WHERE user_id = ? AND key = ?')
        .bind(value, id, key)
        .run();
    }
    const result = await readiness(await request(planData, { cookie, attemptId: attempt }));
    expect(item(result, 'race')?.status).toBe('missing');
    expect(item(result, 'gym')?.status).toBe('missing');
    expect(item(result, 'pain')?.status).toBe('ok');
    expect(item(await readiness(await patch(cookie, { race: form.race })), 'race')?.status).toBe(
      'ok',
    );
  });

  it('giữ nhiệt khi lưu lại cùng race và bỏ nhiệt khi thay đổi, kể cả cùng giờ xuất phát', async () => {
    const { cookie, repo } = await user();
    await readiness(await patch(cookie, form));
    await repo.planProfile.saveItems(
      {
        raceTemperature: {
          raceDate: date(form.race.date),
          startTime: form.race.startTime,
          temperatureC: 30,
          observedAt: now,
          source: 'climate_average',
        },
      },
      'garmin',
    );
    expect(await readiness(await patch(cookie, { race: form.race }))).toMatchObject({
      raceTemperatureC: 30,
      raceTemperature: { status: 'ok' },
    });
    expect(
      await readiness(await patch(cookie, { race: { ...form.race, distanceM: 10000 } })),
    ).toMatchObject({
      raceTemperatureC: null,
      raceTemperature: { status: 'missing' },
    });
    expect(await repo.planProfile.readItems()).not.toHaveProperty('raceTemperature');
  });

  it('race không có tổng leo dốc vẫn lưu được và giữ nhiệt khi lưu lại (T60)', async () => {
    const { cookie, repo } = await user();
    const race = { ...form.race, elevationGainM: undefined, course: 'flat' as const };
    const first = await readiness(await patch(cookie, { ...form, race }));
    expect(item(first, 'race')?.status).toBe('ok');
    expect((await repo.planProfile.readItems()).race).not.toHaveProperty('elevationGainM');
    await repo.planProfile.saveItems(
      {
        raceTemperature: {
          raceDate: date(race.date),
          startTime: race.startTime,
          temperatureC: 30,
          observedAt: now,
          source: 'climate_average',
        },
      },
      'garmin',
    );
    expect(await readiness(await patch(cookie, { race }))).toMatchObject({
      raceTemperatureC: 30,
      raceTemperature: { status: 'ok' },
    });
    // Leo dốc không ảnh hưởng nhiệt độ race: thêm hay bỏ số mét vẫn giữ nhiệt.
    for (const elevationGainM of [20, undefined])
      expect(
        await readiness(await patch(cookie, { race: { ...race, elevationGainM } })),
      ).toMatchObject({ raceTemperatureC: 30 });
  });

  it('trả 409 cùng cách bổ sung ở cả hai route nháp gọi trực tiếp', async () => {
    const { cookie } = await user();
    const responses = await Promise.all([
      request(standard, { cookie }),
      request(crazy, {
        cookie,
        method: 'POST',
        body: JSON.stringify({ race: { date: '2027-01-10', distanceM: 21097.5 } }),
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(409);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const { requiredItems } = PlanReadinessBlockedSchema.parse(await response.json());
      expect(requiredItems).toHaveLength(12);
      expect(requiredItems.find(({ code }) => code === 'resting_hr')).toEqual({
        code: 'resting_hr',
        status: 'missing',
        source: null,
        observedAt: null,
        expiresAt: null,
        supplement: 'sync_resting_hr',
      });
    }
  });

  it('đọc lịch sử, nhịp tim và mốc theo chủ; mở nhánh thường và chạy nhẹ Crazy', async () => {
    const [a, b] = await Promise.all([user(), user()]);
    await readiness(await patch(a.cookie, form));
    const benchmarkSourceId = 'i12345678';
    const benchmarkId = await activity(a.repo, '2026-12-18', {
      maxHr: 190,
      sourceActivityId: benchmarkSourceId,
    });
    await activity(a.repo, '2026-12-20', { distanceM: 15000 });
    await activity(a.repo, '2026-11-24', { distanceM: 16000 });
    await activity(a.repo, '2026-11-23', { distanceM: 30000 });
    await activity(a.repo, '2026-09-28', { distanceM: 7000 });
    await activity(a.repo, '2026-09-27', { distanceM: 6000 });
    await activity(a.repo, '2026-12-18', { sport: 'cycling', distanceM: 80000 });
    await activity(a.repo, '2025-12-20', { maxHr: 208 });
    const otherId = await activity(b.repo, '2026-12-19', { distanceM: 75000, maxHr: 205 });
    await b.repo.healthDaily.upsert({
      localDate: date('2026-12-21'),
      restingHr: 45,
      hrvMs: null,
      sleepDurationS: null,
      sleepScore: null,
      source: 'garmin',
    });
    for (const [day, restingHr] of [
      ['2026-12-19', 49],
      ['2026-12-20', null],
    ] as const) {
      await a.repo.healthDaily.upsert({
        localDate: date(day),
        restingHr,
        hrvMs: null,
        sleepDurationS: null,
        sleepScore: null,
        source: 'garmin',
      });
    }
    await b.repo.syncState.advance('garmin', now);
    expect(
      item(
        await readiness(await request(planData, { cookie: a.cookie, attemptId: attempt })),
        'weekly_km',
      )?.status,
    ).toBe('missing');
    await a.repo.syncState.advance('intervals_icu', '2026-12-17T12:00:00.000Z');
    expect(
      item(
        await readiness(await request(planData, { cookie: a.cookie, attemptId: attempt })),
        'weekly_km',
      )?.status,
    ).toBe('expired');
    await a.repo.syncState.advance('intervals_icu', now);
    expect((await patch(a.cookie, { effortActivityId: otherId })).status).toBe(404);
    expect((await patch(b.cookie, { effortActivityId: benchmarkSourceId })).status).toBe(404);
    expect(
      await readiness(await patch(a.cookie, { effortActivityId: benchmarkSourceId })),
    ).toMatchObject({ decision: 'benchmark_pending', heartRate: { measuredHrMax: 190 } });
    expect(await readiness(await patch(a.cookie, { effortActivityId: benchmarkId }))).toMatchObject(
      {
        decision: 'benchmark_pending',
        heartRate: { measuredHrMax: 190 },
      },
    );
    const pendingDraft = await request(standard, { cookie: a.cookie, attemptId: attempt });
    expect(pendingDraft.status).toBe(200);
    expect(PlanCheckDraftSchema.parse(await pendingDraft.json()).check.results[0]).toMatchObject({
      status: 'pass',
      actual: 12,
    });
    const gatedDraft = await request(standard, { cookie: a.cookie, attemptId: nextAttempt });
    expect(gatedDraft.status).toBe(409);
    const blocked = PlanReadinessBlockedSchema.parse(await gatedDraft.json());
    for (const code of ['pain', 'injury']) {
      expect(blocked.requiredItems.find((entry) => entry.code === code)?.status).toBe('expired');
    }

    await a.repo.planProfile.saveItems(
      {
        benchmark: {
          activityId: benchmarkId,
          candidate: {
            date: date('2026-12-18'),
            distanceM: 5000,
            timeS: 1265,
            gpsStable: true,
            elevationGainM: 10,
          },
        },
      },
      'garmin',
    );
    const result = await createProfileService(a.repo.planProfile, clock).inspect(attempt);
    expect(result.readiness).toMatchObject({
      decision: 'ready',
      benchmark: { effortConfirmedByPenn: true },
      heartRate: { measuredHrMax: 190 },
    });
    expect(item(result.readiness, 'resting_hr')).toMatchObject({
      observedAt: '2026-12-19',
      status: 'ok',
    });
    expect(result.inputs).toMatchObject({
      weeklyKm: [7, 0, 0, 0, 0, 0, 0, 0, 46, 0, 0, 20],
      longestRunKm: 16,
    });
    expect(item(result.readiness, 'weekly_run_count')?.status).toBe('ok');
    const draft = await request(standard, { cookie: a.cookie, attemptId: attempt });
    expect(draft.status).toBe(200);
    expect(PlanCheckDraftSchema.parse(await draft.json()).check.results[0]).toMatchObject({
      status: 'pass',
      actual: 12,
    });
    const race = { date: '2027-01-10', distanceM: form.race.distanceM };
    const choices = JSON.stringify({ race, benchmarkChoice: 'retest' });
    const mismatch = await request(crazy, {
      cookie: a.cookie,
      attemptId: attempt,
      method: 'POST',
      body: choices,
    });
    expect(mismatch.status).toBe(409);
    expect(await mismatch.json()).toMatchObject({
      requiredItems: [expect.objectContaining({ code: 'race', status: 'missing' })],
    });
    const easy = await readiness(
      await patch(a.cookie, {
        race: { ...form.race, ...race },
        parQ: { ...form.parQ, answers: [true, false, false, false, false, false, false] },
      }),
    );
    expect(easy.decision).toBe('easy_only');
    const preview = await request(crazy, {
      cookie: a.cookie,
      attemptId: attempt,
      method: 'POST',
      body: choices,
    });
    expect(preview.status).toBe(200);
    expect(CrazyPreviewResponseSchema.parse(await preview.json()).plan).toMatchObject({
      status: 'easy_only',
      advisory: 'CONSULT_DOCTOR',
      goal: null,
      benchmark: { status: 'none' },
    });
  });

  it('chế độ Cơ bản: người mới tự khai lịch sử và kết quả gần đây là lập được plan (T59)', async () => {
    const { cookie } = await user();
    const { race, availability, pain, injuries, parQ } = form;
    const saved = await patch(cookie, {
      race,
      availability,
      pain,
      injuries,
      parQ,
      planMode: 'basic',
      selfHistory: { weeklyKm: 20, weeklyRunCount: 3, longestRunKm: 10 },
      selfResult: { date: '2026-12-12', distanceM: 5000, timeS: 1680, allOut: true, flat: true },
    });
    expect(saved.status).toBe(200);
    const result = await readiness(await request(planData, { cookie, attemptId: attempt }));
    const open = result.requiredItems.filter(
      ({ code, status }) => status !== 'ok' && !result.waived.includes(code),
    );
    expect(open).toEqual([]);
    expect(result).toMatchObject({
      decision: 'ready',
      planMode: 'basic',
      paceBasis: 'self_reported_result',
    });
    expect(result.waived).toEqual(['heart_rate', 'resting_hr', 'gym']);
    const draft = await request(standard, { cookie, attemptId: attempt });
    expect(draft.status).toBe(200);
    const { check } = PlanCheckDraftSchema.parse(await draft.json());
    expect(check.results.filter(({ status }) => status === 'fail')).toEqual([]);

    const crazyPreview = await request(crazy, {
      cookie,
      attemptId: attempt,
      method: 'POST',
      body: JSON.stringify({ race: { date: '2027-03-14', distanceM: 21097.5 } }),
    });
    expect(crazyPreview.status).toBe(409);
    expect(await crazyPreview.json()).toMatchObject({ error: { code: 'crazy_needs_advanced' } });
    const crazyPlan = await request('/api/plans/preview', {
      cookie,
      attemptId: attempt,
      method: 'POST',
      body: JSON.stringify({ kind: 'crazy', name: 'Race gần', longRunWeekday: 7 }),
    });
    expect(crazyPlan.status).toBe(409);
    expect(await crazyPlan.json()).toMatchObject({
      error: { code: 'plan_generation_failed' },
    });

    const future = await patch(
      cookie,
      {
        selfResult: { date: '2027-01-01', distanceM: 5000, timeS: 1500, allOut: true, flat: true },
      },
      nextAttempt,
    );
    expect(future.status).toBe(400);
    const ancient = await patch(
      cookie,
      {
        selfResult: { date: '2025-01-01', distanceM: 5000, timeS: 1500, allOut: true, flat: true },
      },
      nextAttempt,
    );
    expect(ancient.status).toBe(400);
  });
});
