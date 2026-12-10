import { ApiErrorSchema, PlanCheckDraftSchema, PlanCheckSchema } from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import app from '../../index';
import { ORIGIN, fakeEnv, url } from '../../testing/fake-env';

const path = '/api/plan-check/draft';

async function sessionCookie() {
  const res = await app.request(
    url('/api/__test__/session'),
    { method: 'POST', headers: { Origin: ORIGIN } },
    fakeEnv({ ENV: 'test', DB: env.DB }),
  );
  expect(res.status).toBe(200);
  const cookie = res.headers.get('Set-Cookie')?.split(';')[0];
  if (!cookie) throw new Error('Thiếu cookie phiên test');
  return cookie;
}

describe('GET /api/plan-check/draft', () => {
  it('trả 401 khi chưa đăng nhập, kể cả ENV=test', async () => {
    const res = await app.request(url(path), {}, fakeEnv({ ENV: 'test' }));
    expect(res.status).toBe(401);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe('unauthorized');
  });

  it('trả 409 khi production chưa có nguồn dữ liệu', async () => {
    const res = await app.request(
      url(path),
      { headers: { Cookie: await sessionCookie() } },
      fakeEnv({ DB: env.DB }),
    );
    expect(res.status).toBe(409);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe('plan_inputs_unavailable');
  });

  it('trả DTO 200 vừa đủ cho màn hình và không lưu cache', async () => {
    const res = await app.request(
      url(path),
      { headers: { Cookie: await sessionCookie() } },
      fakeEnv({ ENV: 'test', DB: env.DB }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    // Schema strict bắt cả field thừa trong response, gồm snapshot và dữ liệu hồ sơ.
    const draft = PlanCheckDraftSchema.parse(await res.json());
    const check = PlanCheckSchema.parse(draft.check);
    expect(check.approvable).toBe(true);
    expect(check.results.map(({ status }) => status)).toEqual(Array(15).fill('pass'));
    expect(draft.plan).toEqual({ distanceM: 10000, daysToRace: 66 });
  });
});
