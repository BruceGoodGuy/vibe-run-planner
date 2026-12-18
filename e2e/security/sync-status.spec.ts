import { expect, test } from '@playwright/test';
import { signInForTest } from '../helpers/auth';
import { PREVIEW_URL } from '../helpers/urls';

test.use({ baseURL: PREVIEW_URL });

const STATUS_PATH = '/api/sync/status';

test('trạng thái đồng bộ yêu cầu phiên đăng nhập và cấm cache lỗi', async ({ request }) => {
  const res = await request.get(STATUS_PATH);

  expect(res.status()).toBe(401);
  expect(res.headers()['cache-control']).toBe('no-store');
  expect(await res.json()).toMatchObject({ error: { code: 'unauthorized' } });
});

test('tài khoản mới có mốc đồng bộ rỗng và cấm cache trạng thái', async ({ context, request }) => {
  const { sessionId } = await signInForTest(context, PREVIEW_URL);
  const res = await request.get(STATUS_PATH, {
    headers: { Cookie: `__Host-session=${sessionId}` },
  });

  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toBe('no-store');
  expect(await res.json()).toEqual({
    source: 'intervals_icu',
    lastSyncedAt: null,
    lastError: null,
  });
});
