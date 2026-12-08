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
      throw new Error('ping không cần service');
    },
  }),
);

describe('testSupportRoutes', () => {
  it('ENV=test thì hoạt động', async () => {
    const res = await app.request(url('/api/__test__/ping'), {}, fakeEnv({ ENV: 'test' }));
    expect(res.status).toBe(200);
  });

  it.each(['production', 'development'])('ENV=%s thì 404 như route không tồn tại', async (mode) => {
    const res = await app.request(url('/api/__test__/ping'), {}, fakeEnv({ ENV: mode }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Không tìm thấy' } });
  });
});
