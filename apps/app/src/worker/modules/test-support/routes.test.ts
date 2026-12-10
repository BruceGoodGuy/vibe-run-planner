import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../../lib/app-env';
import { requestContext } from '../../middleware/request-context';
import { fakeEnv, url } from '../../testing/fake-env';
import { testSupportRoutes } from './routes';

// Lớp chặn thứ hai: kể cả khi đã có phiên (T06), route test-only vẫn 404 ngoài ENV=test.
const app = new Hono<AppEnv>();
app.use('*', requestContext());
app.route(
  '/api/__test__',
  testSupportRoutes({
    serviceFor: () => {
      throw new Error('ngoài ENV=test không được chạm tới service');
    },
  }),
);

describe('testSupportRoutes', () => {
  it('ENV=test thì hoạt động', async () => {
    const res = await app.request(url('/api/__test__/ping'), {}, fakeEnv({ ENV: 'test' }));
    expect(res.status).toBe(200);
  });

  // Các endpoint POST nguy hiểm hơn /ping: tạo phiên hay gắn passkey không qua WebAuthn, xoá người dùng.
  const cases = ['production', 'development'].flatMap((mode) =>
    (
      [
        ['GET', '/api/__test__/ping'],
        ['POST', '/api/__test__/session'],
        ['POST', '/api/__test__/passkey'],
        ['POST', '/api/__test__/reset-auth'],
      ] as const
    ).map(([method, path]) => ({ mode, method, path })),
  );

  it.each(cases)('ENV=$mode: $method $path trả 404 như route không tồn tại', async (c) => {
    const res = await app.request(
      url(c.path),
      {
        method: c.method,
        headers: { Origin: new URL(url('/')).origin, 'Content-Type': 'application/json' },
        body: c.method === 'POST' ? JSON.stringify({ displayName: 'Kẻ lạ' }) : undefined,
      },
      fakeEnv({ ENV: c.mode }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Không tìm thấy' } });
  });
});
