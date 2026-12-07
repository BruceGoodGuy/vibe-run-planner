import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { AppEnv } from '../lib/app-env';
import { SESSION_COOKIE } from '../lib/session';
import { fakeEnv, url } from '../testing/fake-env';
import { isTestHost, requestContext } from './request-context';

const app = new Hono<AppEnv>();
app.use('*', requestContext());
app.all('*', (c) => c.json({ requestId: c.var.requestId, mode: c.var.config.mode }));

let consoleLog: MockInstance<typeof console.log>;
const logged = () =>
  consoleLog.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);

beforeEach(() => {
  consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  consoleLog.mockRestore();
});

describe('requestContext', () => {
  it('gắn requestId và config, trả X-Request-Id trùng với log', async () => {
    const res = await app.request(url('/api/plans'), {}, fakeEnv());
    const body = await res.json<{ requestId: string; mode: string }>();
    expect(body.mode).toBe('production');
    expect(res.headers.get('X-Request-Id')).toBe(body.requestId);
    expect(logged()[0]).toMatchObject({ requestId: body.requestId });
  });

  it('log mỗi request /api: method, path, status; không có query, cookie hay header', async () => {
    await app.request(
      url('/api/plans?token=bi-mat'),
      { method: 'DELETE', headers: { Cookie: `${SESSION_COOKIE}=bi-mat`, 'X-Api-Key': 'bi-mat' } },
      fakeEnv(),
    );
    const lines = consoleLog.mock.calls.map(([line]) => String(line));
    expect(lines.join('\n')).not.toContain('bi-mat');
    expect(logged()).toEqual([
      {
        level: 'info',
        event: 'request',
        requestId: expect.any(String) as string,
        method: 'DELETE',
        path: '/api/plans',
        status: 200,
      },
    ]);
  });

  it('không log request ngoài /api (asset, trang SPA)', async () => {
    await app.request(url('/plan/1'), {}, fakeEnv());
    expect(logged()).toEqual([]);
  });

  it('env sai: 500 misconfigured, log chỉ có tên trường, không có giá trị', async () => {
    const res = await app.request(url('/api/plans'), {}, fakeEnv({ ENV: 'gia-tri-la' }));
    expect(res.status).toBe(500);
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    const lines = logged();
    expect(lines[0]).toMatchObject({ level: 'error', event: 'invalid_env', fields: ['ENV'] });
    expect(JSON.stringify(lines)).not.toContain('gia-tri-la');
  });

  it('ENV=test trên host thật: 500 và log test_mode_on_public_host', async () => {
    const res = await app.request(
      'https://vibe-run-planner.khoauth.workers.dev/api/x',
      {},
      fakeEnv({ ENV: 'test' }),
    );
    expect(res.status).toBe(500);
    expect(logged()[0]).toMatchObject({ level: 'error', event: 'test_mode_on_public_host' });
  });
});

describe('isTestHost', () => {
  it.each(['localhost', '127.0.0.1', '[::1]', 'run-planner.test', 'a.b.test'])('%s: được', (h) => {
    expect(isTestHost(h)).toBe(true);
  });

  it.each([
    'vibe-run-planner.khoauth.workers.dev',
    'localhost.evil.example',
    'test',
    'evil.test.example',
    'example.com',
    '127.0.0.2',
  ])('%s: không được', (h) => {
    expect(isTestHost(h)).toBe(false);
  });
});
