import { err, ok } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE, denyAllSessions, type SessionVerifier } from '../lib/session';
import { fakeEnv, url } from '../testing/fake-env';
import { appWith } from '../testing/test-app';
import {
  PUBLIC_ROUTES,
  TEST_ONLY_PUBLIC_ROUTES,
  isPublicRoute,
  requireSession,
} from './require-session';

const acceptOnly = (good: string): SessionVerifier => ({
  verify: (raw) =>
    Promise.resolve(raw === good ? ok({ idHash: 'h1', userId: 'u1' }) : err('invalid')),
});

const call = (
  path: string,
  init: RequestInit = {},
  mode = 'production',
  verifier = denyAllSessions,
) =>
  appWith(requireSession({ verifierFor: () => verifier })).request(
    url(path),
    init,
    fakeEnv({ ENV: mode }),
  );

const UNAUTHORIZED = { error: { code: 'unauthorized', message: 'Cần đăng nhập' } };

describe('isPublicRoute', () => {
  it('allowlist: health, luồng đăng nhập (T06) và mã khôi phục (T07), mỗi mục có lý do', () => {
    expect(PUBLIC_ROUTES.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /api/health',
      'POST /api/auth/setup/options',
      'POST /api/auth/setup/verify',
      'POST /api/auth/login/options',
      'POST /api/auth/login/verify',
      'GET /api/auth/recovery/config',
      'POST /api/auth/recovery',
      'POST /api/auth/recovery/passkey/options',
      'POST /api/auth/recovery/passkey/verify',
      'POST /api/auth/logout',
    ]);
    for (const route of PUBLIC_ROUTES) expect(route.reason.length).toBeGreaterThan(10);
  });

  it('route chỉ công khai khi ENV=test: đúng danh sách, mỗi mục có lý do', () => {
    expect(TEST_ONLY_PUBLIC_ROUTES.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /api/__test__/ping',
      'POST /api/__test__/session',
      'POST /api/__test__/passkey',
      'POST /api/__test__/reset-auth',
    ]);
    for (const route of TEST_ONLY_PUBLIC_ROUTES) {
      expect(route.path.startsWith('/api/__test__/')).toBe(true);
      expect(route.reason.length).toBeGreaterThan(10);
    }
  });

  it('khớp chính xác method và path', () => {
    expect(isPublicRoute('GET', '/api/health', 'production')).toBe(true);
    expect(isPublicRoute('HEAD', '/api/health', 'production')).toBe(true);
    for (const [method, path] of [
      ['POST', '/api/health'],
      ['GET', '/api/health/'],
      ['GET', '/api/healthx'],
      ['GET', '/api/health/x'],
      ['GET', '/api/HEALTH'],
    ] as const) {
      expect(isPublicRoute(method, path, 'production'), `${method} ${path}`).toBe(false);
    }
  });

  it('route test-only chỉ công khai khi ENV=test', () => {
    expect(isPublicRoute('GET', '/api/__test__/ping', 'test')).toBe(true);
    expect(isPublicRoute('GET', '/api/__test__/ping', 'production')).toBe(false);
    expect(isPublicRoute('GET', '/api/__test__/ping', 'development')).toBe(false);
  });
});

describe('requireSession', () => {
  it('route công khai đi qua không cần cookie', async () => {
    expect((await call('/api/health')).status).toBe(200);
  });

  it('không có cookie thì 401', async () => {
    const res = await call('/api/plans');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(UNAUTHORIZED);
  });

  it.each([
    ['cookie rỗng', `${SESSION_COOKIE}=`],
    ['sai tên cookie', 'session=good'],
    ['thiếu tiền tố __Host-', '__Secure-session=good'],
    ['phiên không hợp lệ', `${SESSION_COOKIE}=bad`],
  ])('%s thì 401', async (_name, cookie) => {
    const res = await call(
      '/api/plans',
      { headers: { Cookie: cookie } },
      'production',
      acceptOnly('good'),
    );
    expect(res.status).toBe(401);
  });

  it('phiên hợp lệ thì cho qua và gắn session', async () => {
    const res = await call(
      '/api/plans',
      { headers: { Cookie: `${SESSION_COOKIE}=good` } },
      'production',
      acceptOnly('good'),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reached: true, session: { idHash: 'h1', userId: 'u1' } });
  });

  it('denyAllSessions (T05) từ chối mọi cookie', async () => {
    const res = await call('/api/plans', { headers: { Cookie: `${SESSION_COOKIE}=any` } });
    expect(res.status).toBe(401);
  });
});
