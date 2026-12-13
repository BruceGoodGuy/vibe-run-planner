import {
  ApiErrorSchema,
  CrazyPreviewResponseSchema,
  CrazyTooLongSchema,
  PlanCheckDraftSchema,
  PlanCheckSchema,
  PlanPreparationInputSchema,
} from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../index';
import type { AppEnv } from '../../lib/app-env';
import { ORIGIN, fakeEnv, fakeRateLimit, url } from '../../testing/fake-env';
import { testCrazyPreviewSources } from '../test-support';
import { crazyPreviewRoutes } from './routes';

const app = createApp();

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

const previewPath = '/api/plans/crazy/preview';
const race = { date: '2027-01-10', distanceM: 21097.5 };

function preview(body: unknown, headers: HeadersInit = {}, bindings?: Env) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Content-Type', 'application/json');
  if (!requestHeaders.has('Origin')) requestHeaders.set('Origin', ORIGIN);
  return app.request(
    url(previewPath),
    { method: 'POST', headers: requestHeaders, body: JSON.stringify(body) },
    bindings ?? fakeEnv({ ENV: 'test', DB: env.DB }),
  );
}

describe('POST /api/plans/crazy/preview', () => {
  it.each([
    {
      overrides: { heartRate: {} },
      code: 'missing_hr_reference',
      message: 'Chưa có nhịp tim tối đa hoặc nhịp tim ngưỡng để lập plan.',
    },
    {
      overrides: { availability: [] },
      code: 'no_available_training_day',
      message: 'Hãy thêm ít nhất một ngày chạy vào lịch rảnh để lập plan.',
    },
  ])('trả 409 và thông báo riêng cho $code', async ({ overrides, code, message }) => {
    const userId = 'penn-test';
    const inputs = PlanPreparationInputSchema.parse(
      await testCrazyPreviewSources.loadInputs(userId),
    );
    const routes = new Hono<AppEnv>();
    routes.use('*', async (c, next) => {
      c.set('session', { userId, idHash: 'test-session' });
      await next();
    });
    routes.route(
      '/api/plans/crazy',
      crazyPreviewRoutes(() => ({
        ...testCrazyPreviewSources,
        loadInputs: () => Promise.resolve({ ...inputs, ...overrides }),
      })),
    );
    const response = await routes.request(url(previewPath), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ race, benchmarkChoice: 'reuse' }),
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: { code, message } });
  });

  it('yêu cầu phiên kể cả trong ENV=test', async () => {
    const response = await preview({ race });
    expect(response.status).toBe(401);
    expect(ApiErrorSchema.parse(await response.json()).error.code).toBe('unauthorized');
  });

  it('chặn Origin bên ngoài và áp giới hạn API chung trước khi lập plan', async () => {
    const headers = { Cookie: await sessionCookie(), 'CF-Connecting-IP': '192.0.2.10' };
    const limiter = fakeRateLimit(false);
    const bindings = fakeEnv({ ENV: 'test', DB: env.DB, RATE_LIMIT_API: limiter });
    const crossOrigin = await preview(
      { race },
      { ...headers, Origin: 'https://other.test' },
      bindings,
    );
    expect(crossOrigin.status).toBe(403);
    expect(limiter.keys).toEqual([]);
    const limited = await preview({ race }, headers, bindings);
    expect(limited.status).toBe(429);
    expect(limiter.keys).toEqual(['api:192.0.2.10']);
    expect(limited.headers.get('Retry-After')).toBe('60');
  });

  it('chặn trường thừa ở cả hai cấp và giới hạn kích thước trước khi parse', async () => {
    const headers = { Cookie: await sessionCookie() };
    for (const body of [
      { race, today: '2026-12-01' },
      { race: { ...race, forecastTemperatureC: 25 } },
    ]) {
      const invalid = await preview(body, headers);
      expect(invalid.status).toBe(400);
      expect(ApiErrorSchema.parse(await invalid.json()).error.code).toBe('invalid_body');
    }
    const oversized = await preview({ race, extra: 'x'.repeat(16 * 1024) }, headers);
    expect(oversized.status).toBe(413);
    expect(ApiErrorSchema.parse(await oversized.json()).error.code).toBe('payload_too_large');
  });

  it('chỉ dùng nguồn tổng hợp trong ENV=test và luôn trả no-store', async () => {
    const headers = { Cookie: await sessionCookie() };
    const unavailable = await preview({ race }, headers, fakeEnv({ DB: env.DB }));
    expect(unavailable.status).toBe(409);
    expect(ApiErrorSchema.parse(await unavailable.json()).error.code).toBe(
      'plan_inputs_unavailable',
    );
    expect(unavailable.headers.get('Cache-Control')).toBe('no-store');

    const success = await preview({ race }, headers);
    expect(success.status).toBe(200);
    expect(success.headers.get('Cache-Control')).toBe('no-store');
    const dto = CrazyPreviewResponseSchema.parse(await success.json());
    expect(dto.plan.benchmark.status).toBe('test_scheduled');
    expect(dto.setup.benchmarkChoice).toBe('retest');
  });

  it('trả 409 kèm ngưỡng và gợi ý plan thường khi đủ 56 ngày cho HM', async () => {
    const response = await preview(
      { race: { ...race, date: '2027-02-11' } },
      {
        Cookie: await sessionCookie(),
      },
    );
    expect(response.status).toBe(409);
    expect(CrazyTooLongSchema.parse(await response.json())).toMatchObject({
      error: { code: 'CRAZY_TOO_LONG' },
      suggestion: 'standard',
      daysToRace: 56,
      limits: { crazyMinDays: 7, standardMinDays: 56 },
    });
  });
});
