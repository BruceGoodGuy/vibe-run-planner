import { expect, test } from '@playwright/test';
import { PREVIEW_URL } from '../helpers/urls';

/*
 * Cookie phiên trên bản build production (SECURITY §1, T06): cờ đúng, ID 256 bit, cookie giả hay
 * đã thu hồi thì 401 ngay.
 */
test.use({ baseURL: PREVIEW_URL });

const Origin = new URL(PREVIEW_URL).origin;

async function newSession(request: import('@playwright/test').APIRequestContext) {
  const res = await request.post('/api/__test__/session', { headers: { Origin }, data: {} });
  expect(res.status()).toBe(200);
  return { res, body: (await res.json()) as { sessionId: string } };
}

test('Set-Cookie: __Host-, HttpOnly, Secure, SameSite=Strict, Path=/, 30 ngày, không Domain', async ({
  request,
}) => {
  const { res, body } = await newSession(request);
  const header = res.headers()['set-cookie'] ?? '';
  expect(header).toMatch(/^__Host-session=[A-Za-z0-9_-]{43};/);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=2592000']) {
    expect(header).toContain(flag);
  }
  expect(header).not.toMatch(/Domain=/i);
  expect(body.sessionId).toMatch(/^[A-Za-z0-9_-]{43}$/);
});

test('cookie đúng định dạng nhưng không có trong DB → 401', async ({ request }) => {
  const res = await request.get('/api/account/me', {
    headers: { Cookie: `__Host-session=${'A'.repeat(43)}` },
  });
  expect(res.status()).toBe(401);
});

test('đăng xuất: xoá cookie (Max-Age=0) và phiên bị thu hồi ngay', async ({ request }) => {
  const { body } = await newSession(request);
  const cookie = { Cookie: `__Host-session=${body.sessionId}` };
  expect((await request.get('/api/account/me', { headers: cookie })).status()).toBe(200);
  const out = await request.post('/api/auth/logout', { headers: { ...cookie, Origin } });
  expect(out.status()).toBe(204);
  expect(out.headers()['set-cookie']).toMatch(/__Host-session=;.*Max-Age=0/);
  expect((await request.get('/api/account/me', { headers: cookie })).status()).toBe(401);
});
