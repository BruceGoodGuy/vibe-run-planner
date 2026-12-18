import { ActivityReviewSchema } from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, realDeps } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';

const now = '2026-12-18T03:00:00.000Z';
const app = createApp({ ...realDeps(), clock: { nowMs: () => Date.parse(now) } });
const test = () => fakeEnv({ ENV: 'test', DB: env.DB });

async function owner() {
  const signed = await app.request(
    url('/api/__test__/session'),
    { method: 'POST', headers: { Origin: ORIGIN } },
    test(),
  );
  return signed.headers.get('Set-Cookie')!.split(';')[0]!;
}

const get = (path: string, cookie: string) =>
  app.request(url(path), { headers: { Origin: ORIGIN, Cookie: cookie } }, fakeEnv({ DB: env.DB }));

describe('GET /api/activities/:id (T24)', () => {
  it('trả buổi Test 5K đã phân tích, kèm sức khoẻ ngày chạy', async () => {
    const cookie = await owner();
    const seeded = await app.request(
      url('/api/__test__/test-5k'),
      { method: 'POST', headers: { Origin: ORIGIN, Cookie: cookie } },
      test(),
    );
    expect(seeded.status, await seeded.clone().text()).toBe(200);
    const { activityId } = await seeded.json<{ activityId: string }>();
    const res = await get(`/api/activities/${activityId}`, cookie);
    expect(res.status).toBe(200);
    const review = ActivityReviewSchema.parse(await res.json());
    expect(review.activity.name).toBe('Test 5K hết sức');
    expect(review.health).toEqual({ sleepDurationS: 21960, hrvMs: 50, restingHr: 48 });
    expect(review.metrics?.kmSplits).toHaveLength(5);
    expect(review.metrics?.heat.status).toBe('ok');
  });

  it('buổi của người khác hoặc không tồn tại: 404; chưa đăng nhập: 401', async () => {
    const alice = await owner();
    const bob = await owner();
    const seeded = await app.request(
      url('/api/__test__/test-5k'),
      { method: 'POST', headers: { Origin: ORIGIN, Cookie: alice } },
      test(),
    );
    const { activityId } = await seeded.json<{ activityId: string }>();
    expect((await get(`/api/activities/${activityId}`, bob)).status).toBe(404);
    expect((await get('/api/activities/khong-co', bob)).status).toBe(404);
    expect((await get(`/api/activities/${activityId}`, '')).status).toBe(401);
  });
});
