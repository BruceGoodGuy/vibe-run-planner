import { describe, expect, it } from 'vitest';
import { fakeEnv, fakeRateLimit, url } from '../testing/fake-env';
import { appWith } from '../testing/test-app';
import { RETRY_AFTER_SECONDS, rateLimit } from './rate-limit';

const app = appWith(rateLimit());
const get = (path: string, env: Env, ip = '203.0.113.7') =>
  app.request(url(path), { headers: { 'CF-Connecting-IP': ip } }, env);

describe('rateLimit', () => {
  it('trong ngưỡng thì cho qua, khoá gồm route và IP', async () => {
    const api = fakeRateLimit();
    const auth = fakeRateLimit();
    const env = fakeEnv({ RATE_LIMIT_API: api, RATE_LIMIT_AUTH: auth });
    expect((await get('/api/plans', env)).status).toBe(200);
    expect((await get('/api/auth/login', env, '198.51.100.1')).status).toBe(200);
    expect(api.keys).toEqual(['api:203.0.113.7']);
    expect(auth.keys).toEqual(['auth:198.51.100.1']);
  });

  it('vượt ngưỡng thì 429 kèm Retry-After, không chạy handler', async () => {
    const res = await get('/api/plans', fakeEnv({ RATE_LIMIT_API: fakeRateLimit(false) }));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS));
    expect(await res.json()).toEqual({
      error: { code: 'rate_limited', message: 'Quá nhiều yêu cầu. Thử lại sau 1 phút.' },
    });
  });

  it('route đăng nhập dùng binding chặt, không dùng binding chung', async () => {
    const env = fakeEnv({
      RATE_LIMIT_API: fakeRateLimit(true),
      RATE_LIMIT_AUTH: fakeRateLimit(false),
    });
    expect((await get('/api/auth/login', env)).status).toBe(429);
    expect((await get('/api/plans', env)).status).toBe(200);
  });

  it('không có IP thì gom vào một khoá chung', async () => {
    const api = fakeRateLimit();
    await app.request(url('/api/plans'), {}, fakeEnv({ RATE_LIMIT_API: api }));
    expect(api.keys).toEqual(['api:unknown']);
  });

  it('không áp cho route ngoài /api', async () => {
    const api = fakeRateLimit(false);
    expect((await get('/plan', fakeEnv({ RATE_LIMIT_API: api }))).status).toBe(200);
    expect(api.keys).toEqual([]);
  });
});
