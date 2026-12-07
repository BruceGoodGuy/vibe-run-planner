import { describe, expect, it } from 'vitest';
import { ORIGIN, fakeEnv, url } from '../testing/fake-env';
import { appWith } from '../testing/test-app';
import { originCheck } from './origin-check';

const app = appWith(originCheck());
const send = (method: string, origin?: string) =>
  app.request(
    url('/api/x'),
    { method, headers: origin === undefined ? {} : { Origin: origin } },
    fakeEnv(),
  );

describe('originCheck', () => {
  it('GET và HEAD không cần Origin', async () => {
    expect((await send('GET')).status).toBe(200);
    expect((await send('HEAD')).status).toBe(200);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])(
    '%s cùng origin thì cho qua',
    async (m) => {
      expect((await send(m, ORIGIN)).status).toBe(200);
    },
  );

  it.each([
    ['thiếu Origin', undefined],
    ['Origin null', 'null'],
    ['host lạ', 'https://evil.test'],
    ['subdomain', 'https://a.run-planner.test'],
    ['khác scheme', 'http://run-planner.test'],
    ['khác cổng', 'https://run-planner.test:8443'],
    ['có đường dẫn', `${ORIGIN}/`],
    ['host chứa host thật', 'https://run-planner.test.evil.test'],
  ])('POST với %s thì 403', async (_name, origin) => {
    const res = await send('POST', origin);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: { code: 'forbidden_origin', message: 'Yêu cầu bị từ chối' },
    });
  });
});
