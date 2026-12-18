import { expect, test, type APIResponse } from '@playwright/test';
import { PREVIEW_URL } from '../helpers/urls';

/*
 * Mặc định chặn (SECURITY §1, T05): mọi /api/* ngoài allowlist cần phiên; request khác
 * GET/HEAD phải có Origin đúng origin của app. Chạy trên bản build production.
 */
test.use({ baseURL: PREVIEW_URL });

const APP_ORIGIN = new URL(PREVIEW_URL).origin;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const PROTECTED_PATHS = [
  '/api/activities/x/review',
  '/api/plans',
  '/api/khong-co',
  '/api/health/x',
  '/api/account/me',
  '/api/account/sessions',
  '/api/account/passkeys',
  '/api/activities/x/checkin',
  '/api/checkins/pending',
  '/api/shoes',
] as const;

async function expectError(res: APIResponse, status: number, code: string): Promise<void> {
  expect(res.status(), `${res.url()}`).toBe(status);
  expect(res.headers()['content-type']).toContain('application/json');
  expect(await res.json()).toMatchObject({ error: { code } });
}

test.describe('Phiên: mặc định chặn /api/*', () => {
  for (const path of PROTECTED_PATHS) {
    for (const method of METHODS) {
      test(`${method} ${path} không có cookie → 401`, async ({ request }) => {
        const res = await request.fetch(path, {
          method,
          // Non-GET gửi Origin đúng để đi qua origin-check, tới bước kiểm phiên.
          headers: method === 'GET' ? {} : { Origin: APP_ORIGIN },
          ...(method === 'GET' ? {} : { data: { a: 1 } }),
        });
        await expectError(res, 401, 'unauthorized');
      });
    }
  }

  test('cookie __Host-session giả → 401 (GET và POST)', async ({ request }) => {
    const cookie = '__Host-session=gia-mao-khong-hop-le';
    await expectError(
      await request.get('/api/plans', { headers: { Cookie: cookie } }),
      401,
      'unauthorized',
    );
    await expectError(
      await request.post('/api/plans', {
        headers: { Cookie: cookie, Origin: APP_ORIGIN },
        data: { a: 1 },
      }),
      401,
      'unauthorized',
    );
  });

  test('GET /api/health công khai: 200 không cần cookie', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  test('POST /api/health cùng Origin vẫn cần phiên → 401', async ({ request }) => {
    const res = await request.post('/api/health', { headers: { Origin: APP_ORIGIN } });
    await expectError(res, 401, 'unauthorized');
  });
});

test.describe('Origin: chống CSRF cho request khác GET', () => {
  test('POST với Origin lạ → 403', async ({ request }) => {
    const res = await request.post('/api/plans', {
      headers: { Origin: 'https://evil.example' },
      data: { a: 1 },
    });
    await expectError(res, 403, 'forbidden_origin');
  });

  test('POST với Origin "null" → 403', async ({ request }) => {
    const res = await request.post('/api/plans', { headers: { Origin: 'null' }, data: { a: 1 } });
    await expectError(res, 403, 'forbidden_origin');
  });

  test('POST thiếu Origin → 403', async ({ request }) => {
    const res = await request.post('/api/plans', { data: { a: 1 } });
    await expectError(res, 403, 'forbidden_origin');
  });

  test('POST với Origin lạ bị chặn trước cả khi có cookie phiên', async ({ request }) => {
    const res = await request.post('/api/health', {
      headers: { Origin: 'https://evil.example', Cookie: '__Host-session=gia' },
    });
    await expectError(res, 403, 'forbidden_origin');
  });
});

test.describe('Endpoint test-only', () => {
  // Server e2e build bằng CLOUDFLARE_ENV=test. Trên máy local cần file ENV=test riêng
  // (docs/TESTING.md), nếu không test này đỏ để báo cấu hình sai thay vì im lặng.
  test('GET /api/__test__/ping → 200 khi Worker chạy ENV=test', async ({ request }) => {
    const res = await request.get('/api/__test__/ping');
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
