import { SyncStatusSchema } from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { createApp } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';
import { twoUsers } from '../../testing/repos';
import { INTERVALS_SYNC_SOURCE } from './ports';

const app = createApp();

async function sessionCookie(userId: string, testEnv: ReturnType<typeof fakeEnv>) {
  const session = await app.request(
    url('/api/__test__/session'),
    {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    testEnv,
  );
  expect(session.status).toBe(200);
  const { sessionId } = await session.json<{ sessionId: string }>();
  return `__Host-session=${sessionId}`;
}

it('chỉ trả mốc thành công của chủ phiên và không cache trạng thái', async () => {
  const { a, aId, bId } = await twoUsers();
  const testEnv = fakeEnv({ DB: env.DB, ENV: 'test' });
  const path = url('/api/sync/status');
  const through = '2026-12-08T12:00:00.000Z';
  await a.syncState.advance(INTERVALS_SYNC_SOURCE, through);
  await a.syncState.set('garmin', 'con-tro-noi-bo');

  const denied = await app.request(path, {}, testEnv);
  expect(denied.status).toBe(401);
  expect(denied.headers.get('Cache-Control')).toBe('no-store');

  for (const [userId, lastSyncedAt] of [
    [aId, through],
    [bId, null],
  ] as const) {
    const response = await app.request(
      path,
      {
        headers: { Cookie: await sessionCookie(userId, testEnv) },
      },
      testEnv,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body: unknown = await response.json();
    expect(body).toEqual({ source: INTERVALS_SYNC_SOURCE, lastSyncedAt, lastError: null });
    expect(SyncStatusSchema.safeParse(body).success).toBe(true);
  }
});

it('trả lỗi có kiểm soát khi mốc trong D1 sai định dạng', async () => {
  const { a, aId } = await twoUsers();
  const testEnv = fakeEnv({ DB: env.DB, ENV: 'test' });
  await a.syncState.advance(INTERVALS_SYNC_SOURCE, '2026-12-08T12:00:00Z');
  const response = await app.request(
    url('/api/sync/status'),
    { headers: { Cookie: await sessionCookie(aId, testEnv) } },
    testEnv,
  );
  expect(response.status).toBe(500);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({
    error: { code: 'internal', message: 'Lỗi máy chủ' },
  });
});

it('các API màn Kết nối và Cài đặt không trả giá trị key nào (T29)', async () => {
  const { aId } = await twoUsers();
  const canary = 'KHOA-CANARY-T29-khong-duoc-lo';
  const testEnv = fakeEnv({
    DB: env.DB,
    ENV: 'test',
    INTERVALS_API_KEY: `${canary}-intervals`,
    RESEND_API_KEY: `${canary}-resend`,
    MAIL_FROM: 'app@example.com',
    MAIL_TO: 'owner@example.com',
  });
  const cookie = await sessionCookie(aId, testEnv);
  const calls: [string, string][] = [
    ['GET', '/api/sync/status'],
    ['GET', '/api/sync/workouts'],
    ['POST', '/api/sync/workouts/retry'],
    ['GET', '/api/account/me'],
    ['GET', '/api/account/sessions'],
    ['GET', '/api/account/passkeys'],
    ['GET', '/api/account/login-log'],
  ];
  for (const [method, path] of calls) {
    const response = await app.request(
      url(path),
      { method, headers: { Cookie: cookie, Origin: ORIGIN } },
      testEnv,
    );
    const text = await response.text();
    expect(response.status, `${method} ${path}: ${text}`).toBeLessThan(500);
    expect(text, `${method} ${path}`).not.toContain(canary);
    expect(text, `${method} ${path}`).not.toContain(cookie.split('=')[1]);
  }
  const overview = await app.request(
    url('/api/sync/workouts'),
    { headers: { Cookie: cookie } },
    testEnv,
  );
  expect(await overview.json()).toMatchObject({ connected: true });
});

it('thử lại đồng bộ: cần phiên, chạy một lượt, xoá lỗi cũ và trả trạng thái mới (T62)', async () => {
  const { a, aId } = await twoUsers();
  const testEnv = fakeEnv({ DB: env.DB, ENV: 'test' });
  const path = url('/api/sync/pull');
  await a.syncState.fail(INTERVALS_SYNC_SOURCE, 'network', '2026-12-08T12:00:00.000Z');

  const denied = await app.request(path, { method: 'POST', headers: { Origin: ORIGIN } }, testEnv);
  expect(denied.status).toBe(401);

  const cookie = await sessionCookie(aId, testEnv);
  const before = SyncStatusSchema.parse(
    await (
      await app.request(url('/api/sync/status'), { headers: { Cookie: cookie } }, testEnv)
    ).json(),
  );
  expect(before.lastError).toEqual({ code: 'network', failedAt: '2026-12-08T12:00:00.000Z' });

  const response = await app.request(
    path,
    { method: 'POST', headers: { Cookie: cookie, Origin: ORIGIN } },
    testEnv,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const body = SyncStatusSchema.parse(await response.json());
  expect(body.lastError).toBeNull();
  expect(body.lastSyncedAt).not.toBeNull();
});
